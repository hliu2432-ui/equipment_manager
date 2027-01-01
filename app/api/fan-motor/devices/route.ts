import { connection, NextResponse } from 'next/server';
import type { FanMotorDevice } from '@/lib/fanMotorTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '风机电机设备加载失败';
}

export async function GET() {
  await connection();

  try {
    const devices = await selectRows<FanMotorDevice>('run_fan_motor_device');
    devices.sort((a, b) => {
      const bySystem = (a.main_system_code ?? '').localeCompare(b.main_system_code ?? '', 'zh-CN');
      return bySystem !== 0
        ? bySystem
        : (a.device_no ?? '').localeCompare(b.device_no ?? '', 'zh-CN');
    });
    return NextResponse.json(devices);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
