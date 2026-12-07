import { amountInWords } from './amount-words';

describe('amountInWords', () => {
  it('says zero', () => {
    expect(amountInWords(0)).toBe('Rupees Zero Only');
  });

  it('writes an invoice total', () => {
    expect(amountInWords(3304)).toBe('Rupees Three Thousand Three Hundred Four Only');
  });

  it('uses lakh and crore', () => {
    expect(amountInWords(12345678)).toBe(
      'Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only',
    );
  });

  it('adds paise', () => {
    expect(amountInWords(99.5)).toBe('Rupees Ninety Nine and Fifty Paise Only');
  });
});
