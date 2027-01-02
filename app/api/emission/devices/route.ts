import { connection, NextResponse } from 'next/server';
import type { EmissionDevice } from '@/lib/emissionTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '排放检测设备加载失败';
}

export async function GET() {
  await connection();

  try {
    const devices = await selectRows<EmissionDevice>('run_emission_device');
    devices.sort((a, b) => {
      const byArea = (a.work_area ?? '').localeCompare(b.work_area ?? '', 'zh-CN');
      return byArea !== 0
        ? byArea
        : (a.device_name ?? '').localeCompare(b.device_name ?? '', 'zh-CN');
    });
    return NextResponse.json(devices);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
