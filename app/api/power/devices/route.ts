import { connection, NextResponse } from 'next/server';
import type { PowerDevice } from '@/lib/powerTypes';
import { parsePowerMeterFlag } from '@/lib/powerTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '电量统计设备加载失败';
}

export async function GET() {
  await connection();

  try {
    const devices = await selectRows<PowerDevice>('run_power_device');
    devices.sort((a, b) => {
      const byDept = (a.factory_department ?? '').localeCompare(
        b.factory_department ?? '',
        'zh-CN',
      );
      return byDept !== 0
        ? byDept
        : (a.device_name ?? '').localeCompare(b.device_name ?? '', 'zh-CN');
    });
    return NextResponse.json(
      devices.map((device) => ({
        ...device,
        has_power_meter: parsePowerMeterFlag(device.has_power_meter),
      })),
    );
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
