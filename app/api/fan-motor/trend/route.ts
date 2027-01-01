import { connection, NextResponse } from 'next/server';
import {
  FAN_AXES,
  FAN_MEASURE_GROUPS,
  FAN_POSITIONS,
  type FanMotorMeasurement,
  type FanMotorMonthly,
  type FanMotorTrendPoint,
} from '@/lib/fanMotorTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '风机电机趋势加载失败';
}

export async function GET(request: Request) {
  await connection();

  try {
    const searchParams = new URL(request.url).searchParams;
    const deviceId = searchParams.get('device_id')?.trim() ?? '';
    if (!deviceId) {
      return NextResponse.json({ error: 'device_id 不能为空' }, { status: 400 });
    }

    const measureGroup = searchParams.get('measure_group')?.trim() ?? '';
    const position = searchParams.get('position')?.trim() ?? '';
    const axis = searchParams.get('axis')?.trim() ?? '';

    if (
      measureGroup &&
      !(FAN_MEASURE_GROUPS as readonly string[]).includes(measureGroup)
    ) {
      return NextResponse.json({ error: 'measure_group 不合法' }, { status: 400 });
    }
    if (position && !(FAN_POSITIONS as readonly string[]).includes(position)) {
      return NextResponse.json({ error: 'position 不合法' }, { status: 400 });
    }
    if (axis && !(FAN_AXES as readonly string[]).includes(axis)) {
      return NextResponse.json({ error: 'axis 不合法' }, { status: 400 });
    }

    const filters: Record<string, string> = { device_id: deviceId };
    if (measureGroup) filters.measure_group = measureGroup;
    if (position) filters.position = position;
    if (axis) filters.axis = axis;

    const [measurements, monthly] = await Promise.all([
      selectRows<FanMotorMeasurement>('run_fan_motor_measurement', filters),
      selectRows<FanMotorMonthly>('run_fan_motor_monthly', { device_id: deviceId }),
    ]);

    const monthlyMap = new Map(monthly.map((item) => [String(item.id), item]));
    const points: FanMotorTrendPoint[] = measurements
      .filter((item) => typeof item.value === 'number' && Number.isFinite(item.value))
      .map((item) => {
        const month = monthlyMap.get(String(item.monthly_id));
        return {
          record_month: item.record_month,
          record_date: month?.record_date ?? null,
          value: item.value as number,
          unit: item.unit,
          measure_group: item.measure_group,
          position: item.position,
          axis: item.axis,
        };
      })
      .sort((a, b) => {
        const byMonth = a.record_month.localeCompare(b.record_month);
        if (byMonth !== 0) return byMonth;
        return (a.record_date ?? '').localeCompare(b.record_date ?? '');
      });

    return NextResponse.json(points);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
