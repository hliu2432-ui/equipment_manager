import { connection, NextResponse } from 'next/server';
import type {
  FanMotorDevice,
  FanMotorMonthly,
  FanMotorMonthlyEnriched,
} from '@/lib/fanMotorTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '风机电机月度记录加载失败';
}

export async function GET(request: Request) {
  await connection();

  try {
    const searchParams = new URL(request.url).searchParams;
    const deviceId = searchParams.get('device_id')?.trim() ?? '';
    const recordMonth = searchParams.get('record_month')?.trim() ?? '';

    if (recordMonth && !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(recordMonth)) {
      return NextResponse.json({ error: 'record_month 格式应为 YYYY-MM' }, { status: 400 });
    }

    const filters: Record<string, string> = {};
    if (deviceId) filters.device_id = deviceId;
    if (recordMonth) filters.record_month = recordMonth;

    const monthly = await selectRows<FanMotorMonthly>(
      'run_fan_motor_monthly',
      Object.keys(filters).length > 0 ? filters : undefined,
    );
    const devices = await selectRows<FanMotorDevice>('run_fan_motor_device');
    const deviceMap = new Map(devices.map((device) => [String(device.id), device]));

    const enriched: FanMotorMonthlyEnriched[] = monthly.map((row) => {
      const device = deviceMap.get(String(row.device_id));
      return {
        ...row,
        device_no: device?.device_no ?? null,
        main_system_code: device?.main_system_code ?? null,
      };
    });

    enriched.sort((a, b) => {
      const byMonth = b.record_month.localeCompare(a.record_month);
      if (byMonth !== 0) return byMonth;
      return (b.record_date ?? '').localeCompare(a.record_date ?? '');
    });

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
