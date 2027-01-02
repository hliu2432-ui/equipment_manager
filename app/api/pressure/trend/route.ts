import { connection, NextResponse } from 'next/server';
import type {
  PressureChamber,
  PressureDevice,
  PressureMonthly,
  PressureMonthlyEnriched,
} from '@/lib/pressureTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '压差趋势加载失败';
}

export async function GET(request: Request) {
  try {
    await connection();
    const params = new URL(request.url).searchParams;
    const deviceId = params.get('device_id')?.trim() ?? '';
    const chamberId = params.get('chamber_id')?.trim() ?? '';
    const fromMonth = params.get('from_month')?.trim() ?? '';
    const toMonth = params.get('to_month')?.trim() ?? '';

    if (
      (fromMonth && !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(fromMonth)) ||
      (toMonth && !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(toMonth))
    ) {
      return NextResponse.json({ error: '月份格式应为 YYYY-MM' }, { status: 400 });
    }

    const [monthlyRows, deviceRows, chamberRows] = await Promise.all([
      selectRows<PressureMonthly>('run_pressure_monthly'),
      selectRows<PressureDevice>('run_pressure_device'),
      selectRows<PressureChamber>('run_pressure_chamber'),
    ]);
    const monthly = Array.isArray(monthlyRows) ? monthlyRows : [];
    const devices = Array.isArray(deviceRows) ? deviceRows : [];
    const chambers = Array.isArray(chamberRows) ? chamberRows : [];
    const deviceMap = new Map(devices.map((device) => [String(device.id), device]));
    const chamberMap = new Map(chambers.map((chamber) => [String(chamber.id), chamber]));

    const rows: PressureMonthlyEnriched[] = monthly
      .map((row) => {
        const device = deviceMap.get(String(row.device_id));
        const chamber = chamberMap.get(String(row.chamber_id));
        return {
          ...row,
          device_no: device?.device_no ?? null,
          workshop: device?.workshop ?? null,
          inspector: device?.inspector ?? null,
          chamber_name: chamber?.chamber_name ?? null,
        };
      })
      .filter((row) => {
        if (deviceId && String(row.device_id) !== deviceId) return false;
        if (chamberId && String(row.chamber_id) !== chamberId) return false;
        if (fromMonth && row.record_month < fromMonth) return false;
        if (toMonth && row.record_month > toMonth) return false;
        return true;
      })
      .sort((a, b) => a.record_month.localeCompare(b.record_month));

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
