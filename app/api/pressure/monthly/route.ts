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
  return '压差倾向月度记录加载失败';
}

export async function GET(request: Request) {
  try {
    await connection();
    const params = new URL(request.url).searchParams;
    const deviceId = params.get('device_id')?.trim() ?? '';
    const chamberId = params.get('chamber_id')?.trim() ?? '';
    const recordMonth = params.get('record_month')?.trim() ?? '';
    const dataStatus = params.get('data_status')?.trim() ?? '';
    const keyword = params.get('keyword')?.trim().toLowerCase() ?? '';

    if (recordMonth && !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(recordMonth)) {
      return NextResponse.json({ error: 'record_month 格式应为 YYYY-MM' }, { status: 400 });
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
        if (recordMonth && row.record_month !== recordMonth) return false;
        if (dataStatus && row.data_status !== dataStatus) return false;
        if (keyword) {
          const text = [
            row.device_name,
            row.device_no,
            row.chamber_no,
            row.chamber_name,
            row.remark,
          ]
            .join(' ')
            .toLowerCase();
          if (!text.includes(keyword)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const byMonth = b.record_month.localeCompare(a.record_month);
        if (byMonth !== 0) return byMonth;
        const byDevice = (a.device_name ?? '').localeCompare(b.device_name ?? '', 'zh-CN');
        if (byDevice !== 0) return byDevice;
        return (a.chamber_no ?? '').localeCompare(b.chamber_no ?? '', 'zh-CN', {
          numeric: true,
        });
      });

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
