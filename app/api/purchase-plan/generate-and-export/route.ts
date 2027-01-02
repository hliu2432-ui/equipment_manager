import { NextResponse } from 'next/server';
import type { PurchasePlan, SparePart } from '@/lib/sparePartsTypes';
import {
  DEFAULT_NEAR_WARNING_RATIO,
  enrichSparePart,
  toQuantity,
} from '@/lib/sparePartsTypes';
import {
  csvText,
  normalizeQuarter,
} from '@/lib/sparePartsService';
import {
  deleteRowById,
  insertRowReturningId,
  selectRows,
  updateRowById,
} from '@/lib/serverDb';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '采购计划生成或导出失败';
}

export async function POST(request: Request) {
  try {
    const quarterInput = new URL(request.url).searchParams.get('quarter')?.trim() ?? '';
    const normalized = normalizeQuarter(quarterInput);
    if (!normalized) {
      return NextResponse.json(
        { error: 'quarter 格式应为 2026Q1、2026-Q1 或 2026年第一季度' },
        { status: 400 },
      );
    }

    const partRows = await selectRows<SparePart>('spare_parts');
    const parts = Array.isArray(partRows) ? partRows : [];
    const warnings = parts
      .map((part) => enrichSparePart(part, DEFAULT_NEAR_WARNING_RATIO))
      .filter((part) => part.is_warning);

    const existingRows = await selectRows<PurchasePlan>('purchase_plan', {
      quarter: normalized.quarter,
    });
    const existingByPart = new Map<string, PurchasePlan>();
    const warningPartIds = new Set(warnings.map((part) => String(part.id)));
    for (const plan of Array.isArray(existingRows) ? existingRows : []) {
      if (plan.part_id !== null && plan.part_id !== undefined) {
        const partId = String(plan.part_id);
        existingByPart.set(partId, plan);
        if (!warningPartIds.has(partId)) {
          await deleteRowById('purchase_plan', plan.id);
        }
      }
    }

    const now = new Date().toISOString();
    const generated: PurchasePlan[] = [];

    for (const part of warnings) {
      const suggestQty = Math.max(part.safety_stock_computed - part.balance_qty_computed, 0);
      const existing = existingByPart.get(String(part.id));
      const values = {
        quarter: normalized.quarter,
        part_id: part.id,
        warehouse_code: part.warehouse_code,
        warehouse_location: part.warehouse_location,
        part_no: part.part_no || '',
        part_name: part.part_name,
        spec: part.spec,
        install_location: part.install_location,
        balance_qty: part.balance_qty_computed,
        safety_stock: part.safety_stock_computed,
        suggest_qty: suggestQty,
        unit: part.unit,
        required_date: normalized.endDate,
        status: existing?.status || '待采购',
        remark: existing?.remark ?? null,
        updated_at: now,
      };

      if (existing) {
        await updateRowById('purchase_plan', existing.id, values);
        generated.push({ ...existing, ...values } as PurchasePlan);
      } else {
        const id = await insertRowReturningId('purchase_plan', {
          ...values,
          created_at: now,
        });
        if (id === null) {
          throw new Error(`采购计划写入失败：${part.part_no}`);
        }
        generated.push({
          ...values,
          id,
          created_at: now,
        } as PurchasePlan);
      }
    }

    generated.sort((a, b) => (a.part_no ?? '').localeCompare(b.part_no ?? '', 'zh-CN'));
    const csv = csvText(
      [
        '序号',
        '季度',
        '货位编码',
        '物料位置',
        '物料编号',
        '物料名称',
        '规格型号',
        '单位',
        '安装位置',
        '当前结存',
        '安全库存',
        '建议采购数',
        '需求日期',
        '状态',
        '备注',
      ],
      generated.map((plan, index) => [
        index + 1,
        plan.quarter,
        plan.warehouse_code ?? '',
        plan.warehouse_location ?? '',
        plan.part_no ?? '',
        plan.part_name ?? '',
        plan.spec ?? '',
        plan.unit ?? '',
        plan.install_location ?? '',
        toQuantity(plan.balance_qty),
        toQuantity(plan.safety_stock),
        toQuantity(plan.suggest_qty),
        plan.required_date ?? '',
        plan.status ?? '',
        plan.remark ?? '',
      ]),
    );

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="purchase-plan-${normalized.quarter}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessageOf(error) }, { status: 500 });
  }
}
