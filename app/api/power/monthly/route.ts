import { connection, NextResponse } from 'next/server';
import type {
  PowerDevice,
  PowerMonthly,
  PowerMonthlyEnriched,
} from '@/lib/powerTypes';
import { parsePowerMeterFlag } from '@/lib/powerTypes';
import { selectRows } from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '电量统计月度记录加载失败';
}

function parseMeterFilter(value: string | null): boolean | null {
  if (value === null || value === '') return null;
  if (value === '1' || value.toLowerCase() === 'true') return true;
  if (value === '0' || value.toLowerCase() === 'false') return false;
  return null;
}

export async function GET(request: Request) {
  await connection();

  try {
    const searchParams = new URL(request.url).searchParams;
    const recordMonth = searchParams.get('record_month')?.trim() ?? '';
    const deviceId = searchParams.get('device_id')?.trim() ?? '';
    const factoryDepartment = searchParams.get('factory_department')?.trim() ?? '';
    const branchPlant = searchParams.get('branch_plant')?.trim() ?? '';
    const hasMeterRaw = searchParams.get('has_power_meter');
    const hasMeter = parseMeterFilter(hasMeterRaw);
    const keyword = searchParams.get('keyword')?.trim().toLowerCase() ?? '';

    if (recordMonth && !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(recordMonth)) {
      return NextResponse.json({ error: 'record_month 格式应为 YYYY-MM' }, { status: 400 });
    }
    if (hasMeterRaw && hasMeter === null) {
      return NextResponse.json({ error: 'has_power_meter 不合法' }, { status: 400 });
    }

    const [monthlyRows, devices] = await Promise.all([
      selectRows<PowerMonthly>('run_power_monthly'),
      selectRows<PowerDevice>('run_power_device'),
    ]);
    const deviceMap = new Map(devices.map((device) => [String(device.id), device]));

    const enriched: PowerMonthlyEnriched[] = monthlyRows
      .map((row) => {
        const device = deviceMap.get(String(row.device_id));
        return {
          ...row,
          device_no: device?.device_no ?? null,
          main_system_code: device?.main_system_code ?? null,
          factory_department: device?.factory_department ?? null,
          branch_plant: device?.branch_plant ?? null,
          has_power_meter: device
            ? parsePowerMeterFlag(device.has_power_meter)
            : null,
          rated_power_kw: device?.rated_power_kw ?? null,
          equip_status: device?.equip_status ?? null,
        };
      })
      .filter((row) => {
        if (recordMonth && row.record_month !== recordMonth) return false;
        if (deviceId && String(row.device_id) !== deviceId) return false;
        if (
          factoryDepartment &&
          (row.factory_department ?? '').trim() !== factoryDepartment
        ) {
          return false;
        }
        if (branchPlant && (row.branch_plant ?? '').trim() !== branchPlant) return false;
        if (hasMeter !== null && row.has_power_meter !== hasMeter) return false;
        if (keyword) {
          const text = [
            row.device_name,
            row.device_no,
            row.factory_department,
            row.branch_plant,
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
        return (a.device_name ?? '').localeCompare(b.device_name ?? '', 'zh-CN');
      });

    return NextResponse.json(enriched);
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
