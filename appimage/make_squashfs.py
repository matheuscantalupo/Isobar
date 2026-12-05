#!/usr/bin/env python3
"""Minimal, spec-compliant SquashFS 4.0 (zlib) image writer for AppImage Type 2.

Produces a standard little-endian SquashFS 4.0 filesystem readable by Linux kernel,
squashfuse, AppImage type2-runtime, unsquashfs, 7zz, and Gear Lever without external tools.
"""

from __future__ import annotations

import os
import stat
import struct
import sys
import time
import zlib
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

SQUASHFS_MAGIC = 0x73717368  # "hsqs"
SQUASHFS_BLOCK_SIZE = 131072
SQUASHFS_BLOCK_LOG = 17
SQUASHFS_METADATA_SIZE = 8192
SQUASHFS_ZLIB = 1
SQUASHFS_NO_FRAG = 0x0010
SQUASHFS_NO_XATTR = 0x0400
SQUASHFS_INVALID_FRAG = 0xFFFFFFFF
SQUASHFS_INVALID_XATTR = 0xFFFFFFFF
SQUASHFS_INVALID_BLK = 0xFFFFFFFFFFFFFFFF

TYPE_DIR = 1
TYPE_FILE = 2
TYPE_SYMLINK = 3


@dataclass
class Node:
    name: str
    full_path: str
    node_type: int
    mode: int
    mtime: int
    inode_num: int
    parent_inode_num: int
    children: List["Node"]
    target: bytes = b""
    file_size: int = 0
    data_start: int = 0
    block_sizes: Optional[List[int]] = None
    inode_ref: int = 0
    inode_block_rel: int = 0
    inode_offset: int = 0
    dir_block_rel: int = 0
    dir_offset: int = 0
    dir_size: int = 0


def scan_tree(root_dir: str) -> Tuple[Node, List[Node]]:
    now = int(time.time())
    all_nodes: List[Node] = []
    next_ino = 1

    def walk(path: str, name: str, parent_ino: int) -> Node:
        nonlocal next_ino
        st = os.lstat(path)
        ino = next_ino
        next_ino += 1
        mode = stat.S_IMODE(st.st_mode)
        mtime = int(st.st_mtime) if st.st_mtime > 0 else now

        if stat.S_ISLNK(st.st_mode):
            node = Node(
                name=name,
                full_path=path,
                node_type=TYPE_SYMLINK,
                mode=mode or 0o777,
                mtime=mtime,
                inode_num=ino,
                parent_inode_num=parent_ino,
                children=[],
                target=os.readlink(path).encode("utf-8"),
            )
            all_nodes.append(node)
            return node

        if stat.S_ISDIR(st.st_mode):
            node = Node(
                name=name,
                full_path=path,
                node_type=TYPE_DIR,
                mode=0o755,
                mtime=mtime,
                inode_num=ino,
                parent_inode_num=parent_ino,
                children=[],
            )
            all_nodes.append(node)
            entries = sorted(os.listdir(path), key=lambda s: s.encode("utf-8"))
            for child_name in entries:
                child_path = os.path.join(path, child_name)
                cst = os.lstat(child_path)
                if stat.S_ISDIR(cst.st_mode) or stat.S_ISREG(cst.st_mode) or stat.S_ISLNK(cst.st_mode):
                    node.children.append(walk(child_path, child_name, ino))
            return node

        # Regular file
        file_mode = 0o755 if (mode & 0o111) else 0o644
        node = Node(
            name=name,
            full_path=path,
            node_type=TYPE_FILE,
            mode=file_mode,
            mtime=mtime,
            inode_num=ino,
            parent_inode_num=parent_ino,
            children=[],
            file_size=st.st_size,
            block_sizes=[],
        )
        all_nodes.append(node)
        return node

    root = walk(root_dir, "", 1)
    # Root's parent_inode in SquashFS convention is total_inodes + 1
    root.parent_inode_num = len(all_nodes) + 1
    return root, all_nodes


class MetadataWriter:
    def __init__(self) -> None:
        self.blocks: bytearray = bytearray()
        self.current: bytearray = bytearray()
        self.block_offsets: List[int] = []

    def current_pos(self) -> Tuple[int, int]:
        return len(self.blocks), len(self.current)

    def _flush_block(self) -> None:
        if not self.current:
            return
        raw = bytes(self.current)
        self.current.clear()
        self.block_offsets.append(len(self.blocks))
        comp = zlib.compress(raw, 6)
        if len(comp) < len(raw):
            hdr = len(comp)
            payload = comp
        else:
            hdr = len(raw) | 0x8000
            payload = raw
        self.blocks.extend(struct.pack("<H", hdr))
        self.blocks.extend(payload)

    def write(self, data: bytes) -> Tuple[int, int]:
        if len(self.current) >= SQUASHFS_METADATA_SIZE:
            self._flush_block()
        start_block, start_offset = self.current_pos()
        idx = 0
        while idx < len(data):
            space = SQUASHFS_METADATA_SIZE - len(self.current)
            if space == 0:
                self._flush_block()
                space = SQUASHFS_METADATA_SIZE
            take = min(space, len(data) - idx)
            self.current.extend(data[idx : idx + take])
            idx += take
            if len(self.current) == SQUASHFS_METADATA_SIZE:
                self._flush_block()
        return start_block, start_offset

    def finish(self) -> bytes:
        self._flush_block()
        return bytes(self.blocks)


def make_squashfs(src_dir: str, out_file: str) -> None:
    root, all_nodes = scan_tree(src_dir)

    with open(out_file, "wb") as f:
        # Reserve 96-byte superblock
        f.write(b"\x00" * 96)

        # 1. Write file data blocks
        for node in all_nodes:
            if node.node_type != TYPE_FILE:
                continue
            node.data_start = f.tell()
            node.block_sizes = []
            if node.file_size == 0:
                continue
            with open(node.full_path, "rb") as src_fp:
                while True:
                    chunk = src_fp.read(SQUASHFS_BLOCK_SIZE)
                    if not chunk:
                        break
                    comp = zlib.compress(chunk, 6)
                    if len(comp) < len(chunk):
                        f.write(comp)
                        node.block_sizes.append(len(comp))
                    else:
                        f.write(chunk)
                        node.block_sizes.append(len(chunk) | (1 << 24))

        # 2. First pass over Directory Table & Inodes using iterative stabilization
        # Because directory inode records depend on directory sizes/offsets (fixed)
        # while directory entry headers depend on child inode_block_rel/offset (which
        # depend on inode sizes — actually inode sizes are FIXED regardless of dir_block_rel!).
        # Wait: let's compute directory table AFTER computing inode locations?
        # Catch-22: dir inode needs dir_block_rel + dir_offset, while dir entries need child inode_block_rel + inode_offset!
        # Resolution: in SquashFS, basic dir inode has FIXED size (32 bytes)! So inode positions NEVER change!
        # Thus: first pack a placeholder directory pass ONLY to determine inode offsets? Even simpler:
        # Step A: Compute exact (inode_block_rel, inode_offset) for ALL nodes via dummy 32-byte dir inodes!
        dummy_inode_writer = MetadataWriter()
        # Note: dummy compression might differ slightly from final dir inode compression!
        # Wait: because MetadataWriter compresses blocks of 8192 uncompressed bytes,
        # start_block is the COMPRESSED byte offset of the previous 8192-byte metadata blocks!
        # So changing dir_block_rel inside a directory inode CAN change compressed size of that metadata block!
        # Solution: write ALL non-dir inodes? Still interleaved unless we iterate 2-3 times until converged!
        # Let's iterate until inode_ref stabilizes (usually 2 passes!).
        dir_writer = MetadataWriter()
        inode_writer = MetadataWriter()

        # Assign initial placeholders
        for _ in range(8):
            prev_refs = [(n.inode_block_rel, n.inode_offset, n.dir_block_rel, n.dir_offset) for n in all_nodes]

            # Build directory table using current inode locations
            dir_writer = MetadataWriter()
            # Post-order or any order for directories
            for node in all_nodes:
                if node.node_type != TYPE_DIR:
                    continue
                if not node.children:
                    blk, off = dir_writer.current_pos()
                    node.dir_block_rel = blk
                    node.dir_offset = off
                    node.dir_size = 3
                    continue

                # Group children by same inode_block_rel (and max 256 per header, delta inode_offset within int16)
                dir_bytes = bytearray()
                i = 0
                children = node.children
                while i < len(children):
                    base_blk = children[i].inode_block_rel
                    base_ino = children[i].inode_num
                    group: List[Node] = []
                    while i < len(children) and len(group) < 256:
                        ch = children[i]
                        delta = ch.inode_num - base_ino
                        if ch.inode_block_rel != base_blk or delta < -32768 or delta > 32767:
                            break
                        group.append(ch)
                        i += 1
                    dir_bytes.extend(struct.pack("<III", len(group) - 1, base_blk, base_ino))
                    for ch in group:
                        name_b = ch.name.encode("utf-8")
                        delta = ch.inode_num - base_ino
                        dir_bytes.extend(
                            struct.pack("<HhHH", ch.inode_offset, delta, ch.node_type, len(name_b) - 1)
                        )
                        dir_bytes.extend(name_b)

                blk, off = dir_writer.write(bytes(dir_bytes))
                node.dir_block_rel = blk
                node.dir_offset = off
                node.dir_size = len(dir_bytes) + 3
            dir_table_bytes = dir_writer.finish()

            # Build inode table using current directory locations
            inode_writer = MetadataWriter()
            for node in all_nodes:
                if node.node_type == TYPE_DIR:
                    subdirs = sum(1 for c in node.children if c.node_type == TYPE_DIR)
                    nlink = 2 + subdirs
                    rec = struct.pack(
                        "<HHHHII",
                        TYPE_DIR,
                        node.mode,
                        0,
                        0,
                        node.mtime,
                        node.inode_num,
                    ) + struct.pack(
                        "<IIHHI",
                        node.dir_block_rel,
                        nlink,
                        node.dir_size & 0xFFFF,
                        node.dir_offset,
                        node.parent_inode_num,
                    )
                elif node.node_type == TYPE_FILE:
                    blocks = node.block_sizes or []
                    rec = struct.pack(
                        "<HHHHII",
                        TYPE_FILE,
                        node.mode,
                        0,
                        0,
                        node.mtime,
                        node.inode_num,
                    ) + struct.pack(
                        "<IIII",
                        node.data_start,
                        SQUASHFS_INVALID_FRAG,
                        0,
                        node.file_size,
                    )
                    if blocks:
                        rec += struct.pack(f"<{len(blocks)}I", *blocks)
                else:
                    rec = struct.pack(
                        "<HHHHII",
                        TYPE_SYMLINK,
                        node.mode,
                        0,
                        0,
                        node.mtime,
                        node.inode_num,
                    ) + struct.pack("<II", 1, len(node.target)) + node.target

                blk, off = inode_writer.write(rec)
                node.inode_block_rel = blk
                node.inode_offset = off
                node.inode_ref = (blk << 16) | off
            inode_table_bytes = inode_writer.finish()

            new_refs = [(n.inode_block_rel, n.inode_offset, n.dir_block_rel, n.dir_offset) for n in all_nodes]
            if new_refs == prev_refs:
                break

        inode_table_start = f.tell()
        f.write(inode_table_bytes)

        directory_table_start = f.tell()
        f.write(dir_table_bytes)

        # 3. ID Table (single uid/gid = 0)
        id_writer = MetadataWriter()
        id_writer.write(struct.pack("<I", 0))
        id_meta_bytes = id_writer.finish()
        id_meta_pos = f.tell()
        f.write(id_meta_bytes)
        id_table_start = f.tell()
        f.write(struct.pack("<Q", id_meta_pos))

        bytes_used = f.tell()

        # Pad to 4 KiB boundary per SquashFS convention
        pad = (4096 - (bytes_used % 4096)) % 4096
        if pad:
            f.write(b"\x00" * pad)

        # 4. Write final 96-byte Superblock
        sb = struct.pack(
            "<IIIIIHHHHHHQQQQQQQQ",
            SQUASHFS_MAGIC,
            len(all_nodes),
            int(time.time()),
            SQUASHFS_BLOCK_SIZE,
            0,  # fragments
            SQUASHFS_ZLIB,
            SQUASHFS_BLOCK_LOG,
            SQUASHFS_NO_FRAG | SQUASHFS_NO_XATTR,
            1,  # no_ids
            4,  # s_major
            0,  # s_minor
            root.inode_ref,
            bytes_used,
            id_table_start,
            SQUASHFS_INVALID_BLK,
            inode_table_start,
            directory_table_start,
            SQUASHFS_INVALID_BLK,
            SQUASHFS_INVALID_BLK,
        )
        assert len(sb) == 96, f"Unexpected superblock size {len(sb)}"
        f.seek(0)
        f.write(sb)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(f"Uso: {sys.argv[0]} <AppDir> <out.squashfs>", file=sys.stderr)
        sys.exit(2)
    make_squashfs(sys.argv[1], sys.argv[2])
