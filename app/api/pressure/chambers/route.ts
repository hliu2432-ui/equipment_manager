import { connection, NextResponse } from 'next/server';
import type { PressureChamber } from '@/lib/pressureTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '压差倾向分室加载失败';
}

export async function GET(request: Request) {
  try {
    await connection();
    const deviceId = new URL(request.url).searchParams.get('device_id')?.trim() ?? '';
    const rows = await selectRows<PressureChamber>('run_pressure_chamber');
    let chambers = Array.isArray(rows) ? rows : [];
    if (deviceId) {
      chambers = chambers.filter((chamber) => String(chamber.device_id) === deviceId);
    }
    chambers.sort((a, b) => {
      const byDevice = (a.device_name ?? '').localeCompare(b.device_name ?? '', 'zh-CN');
      if (byDevice !== 0) return byDevice;
      return (a.chamber_no ?? '').localeCompare(b.chamber_no ?? '', 'zh-CN', {
        numeric: true,
      });
    });
    return NextResponse.json(chambers);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
