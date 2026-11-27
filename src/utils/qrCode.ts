import QRCode from 'qrcode';
import type { InventoryItem } from '../types/cssd';

export interface EquipmentQrPayload {
  system: 'CSSD-DONPHUT';
  id: string;
  orderNo: number;
  name: string;
  lot: string;
  unit: string;
  sterileDays: number;
}

export function buildEquipmentQrPayload(item: InventoryItem): string {
  const payload: EquipmentQrPayload = {
    system: 'CSSD-DONPHUT',
    id: item.id,
    orderNo: item.orderNo,
    name: item.name,
    lot: item.lastAutoclaveLot,
    unit: item.unit,
    sterileDays: item.sterileExpiryDays,
  };
  return JSON.stringify(payload);
}

export async function generateEquipmentQrDataUrl(
  item: InventoryItem,
  width = 180
): Promise<string> {
  const text = buildEquipmentQrPayload(item);
  return QRCode.toDataURL(text, {
    width,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export async function generateBatchQrMap(
  items: InventoryItem[],
  width = 160
): Promise<Record<string, string>> {
  const entries = await Promise.all(
    items.map(async (item) => {
      const dataUrl = await generateEquipmentQrDataUrl(item, width);
      return [item.id, dataUrl] as const;
    })
  );
  return Object.fromEntries(entries);
}
