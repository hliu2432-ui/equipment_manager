import { connection, NextResponse } from 'next/server';
import {
  FAN_AXES,
  FAN_MEASURE_GROUPS,
  FAN_POSITIONS,
  type FanMotorMeasurement,
} from '@/lib/fanMotorTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '风机电机测点明细加载失败';
}

const GROUP_ORDER = new Map(FAN_MEASURE_GROUPS.map((group, index) => [group, index]));
const POSITION_ORDER = new Map<string, number>(FAN_POSITIONS.map((position, index) => [position, index]));
const AXIS_ORDER = new Map<string, number>(FAN_AXES.map((axis, index) => [axis, index]));

export async function GET(request: Request) {
  await connection();

  try {
    const searchParams = new URL(request.url).searchParams;
    const monthlyId = searchParams.get('monthly_id')?.trim() ?? '';
    const deviceId = searchParams.get('device_id')?.trim() ?? '';
    const recordMonth = searchParams.get('record_month')?.trim() ?? '';

    let filters: Record<string, string> | undefined;
    if (monthlyId) {
      filters = { monthly_id: monthlyId };
    } else if (deviceId && recordMonth) {
      filters = { device_id: deviceId, record_month: recordMonth };
    } else {
      return NextResponse.json(
        { error: '需要 monthly_id，或 device_id 和 record_month' },
        { status: 400 },
      );
    }

    const rows = await selectRows<FanMotorMeasurement>('run_fan_motor_measurement', filters);
    rows.sort((a, b) => {
      const byGroup =
        (GROUP_ORDER.get(a.measure_group) ?? 99) - (GROUP_ORDER.get(b.measure_group) ?? 99);
      if (byGroup !== 0) return byGroup;
      const byPosition =
        (POSITION_ORDER.get(a.position ?? '') ?? 99) -
        (POSITION_ORDER.get(b.position ?? '') ?? 99);
      if (byPosition !== 0) return byPosition;
      const byAxis =
        (AXIS_ORDER.get(a.axis ?? '') ?? 99) - (AXIS_ORDER.get(b.axis ?? '') ?? 99);
      if (byAxis !== 0) return byAxis;
      return Number(a.id) - Number(b.id);
    });

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
