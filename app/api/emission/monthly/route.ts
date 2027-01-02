import { connection, NextResponse } from 'next/server';
import {
  classifyEmissionResult,
  hasEmissionRetest,
  isEmissionChecked,
  needsEmissionRetest,
  type EmissionDevice,
  type EmissionMonthly,
  type EmissionMonthlyEnriched,
  type EmissionResultClass,
} from '@/lib/emissionTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '排放检测月度记录加载失败';
}

function parseBooleanParam(value: string | null): boolean {
  return value === '1' || value?.toLowerCase() === 'true';
}

export async function GET(request: Request) {
  await connection();

  try {
    const searchParams = new URL(request.url).searchParams;
    const recordMonth = searchParams.get('record_month')?.trim() ?? '';
    const workArea = searchParams.get('work_area')?.trim() ?? '';
    const inspector = searchParams.get('inspector')?.trim() ?? '';
    const deviceType = searchParams.get('device_type')?.trim() ?? '';
    const result = searchParams.get('result')?.trim() ?? '';
    const notRetested = parseBooleanParam(searchParams.get('not_retested'));

    const resultClasses: EmissionResultClass[] = [
      'normal',
      'abnormal',
      'light',
      'unchecked',
      'unknown',
    ];
    if (result && !resultClasses.includes(result as EmissionResultClass)) {
      return NextResponse.json({ error: 'result 不合法' }, { status: 400 });
    }
    if (recordMonth && !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(recordMonth)) {
      return NextResponse.json({ error: 'record_month 格式应为 YYYY-MM' }, { status: 400 });
    }

    const [monthlyRows, devices] = await Promise.all([
      selectRows<EmissionMonthly>('run_emission_monthly'),
      selectRows<EmissionDevice>('run_emission_device'),
    ]);
    const deviceMap = new Map(devices.map((device) => [String(device.id), device]));

    const enriched: EmissionMonthlyEnriched[] = monthlyRows
      .map((row) => {
        const device = deviceMap.get(String(row.device_id));
        const resultClass = classifyEmissionResult(row.check_result);
        return {
          ...row,
          device_no: device?.device_no ?? null,
          main_system_code: device?.main_system_code ?? null,
          work_area: device?.work_area ?? null,
          inspector: device?.inspector ?? null,
          device_type: device?.device_type ?? null,
          self_check_cycle_month: device?.self_check_cycle_month ?? null,
          self_check_cycle_year: device?.self_check_cycle_year ?? null,
          result_class: resultClass,
          is_checked: isEmissionChecked(row),
          has_retest: hasEmissionRetest(row),
          needs_retest: needsEmissionRetest(row),
        };
      })
      .filter((row) => {
        if (recordMonth && row.record_month !== recordMonth) return false;
        if (workArea && (row.work_area ?? '').trim() !== workArea) return false;
        if (inspector && (row.inspector ?? '').trim() !== inspector) return false;
        if (deviceType && (row.device_type ?? '').trim() !== deviceType) return false;
        if (result && row.result_class !== result) return false;
        if (notRetested && !row.needs_retest) return false;
        return true;
      })
      .sort((a, b) => {
        const byMonth = b.record_month.localeCompare(a.record_month);
        if (byMonth !== 0) return byMonth;
        const byArea = (a.work_area ?? '').localeCompare(b.work_area ?? '', 'zh-CN');
        if (byArea !== 0) return byArea;
        return (a.device_name ?? '').localeCompare(b.device_name ?? '', 'zh-CN');
      });

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
