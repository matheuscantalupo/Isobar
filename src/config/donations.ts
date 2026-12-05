export interface PixBeneficiaryConfig {
  pixKey: string;
  fullName: string;
  merchantName: string;
  merchantCity: string;
  stateCode: string;
  countryCode: string;
  currencyCode: string;
  txid: string;
}

export interface DonationPlatformEntry {
  id: string;
  enabled: boolean;
  label: string;
}

export const PIX_DONATION_CONFIG: PixBeneficiaryConfig = {
  pixKey: 'dc81880d-4bc4-43b8-bf05-9c6ddcaaeea1',
  fullName: 'MATHEUS ANTONIO DA SILVA CANTALUPO',
  merchantName: 'MATHEUS CANTALUPO',
  merchantCity: 'RIO DE JANEIRO',
  stateCode: 'RJ',
  countryCode: 'BR',
  currencyCode: '986',
  txid: '***',
};

/**
 * Estrutura modular preparada para futuras plataformas de apoio sem exibir
 * botões ou links inexistentes na interface atual.
 */
export const DONATION_PLATFORMS: DonationPlatformEntry[] = [
  {
    id: 'pix',
    enabled: true,
    label: 'Pix (QR Code & Copia e Cola offline)',
  },
];
