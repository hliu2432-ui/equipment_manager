import { connection, NextResponse } from 'next/server';
import type { PressureDevice } from '@/lib/pressureTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '压差倾向设备加载失败';
}

export async function GET() {
  try {
    await connection();
    const rows = await selectRows<PressureDevice>('run_pressure_device');
    const devices = Array.isArray(rows) ? rows : [];
    devices.sort((a, b) => {
      const byWorkshop = (a.workshop ?? '').localeCompare(b.workshop ?? '', 'zh-CN');
      return byWorkshop !== 0
        ? byWorkshop
        : (a.device_name ?? '').localeCompare(b.device_name ?? '', 'zh-CN');
    });
    return NextResponse.json(devices);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
