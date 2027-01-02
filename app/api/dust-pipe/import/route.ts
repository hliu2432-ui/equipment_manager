import { NextResponse } from 'next/server';
import { importPipeTables, importPipeWorkbook } from '@/lib/pipeImport';

function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return '除尘管道导入失败';
}

function isClientInputError(message: string): boolean {
  return /格式|未识别|不能为空|没有有效|Excel 文件/.test(message);
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!file || typeof file === 'string') {
        return NextResponse.json({ error: '请上传 Excel 文件' }, { status: 400 });
      }
      const result = await importPipeWorkbook(await file.arrayBuffer(), {
        fileName: typeof file.name === 'string' ? file.name : undefined,
      });
      return NextResponse.json(result);
    }

    if (contentType.includes('application/json')) {
      const body = (await request.json()) as {
        rows?: unknown;
        table?: unknown;
        sheets?: unknown;
        sheet_name?: unknown;
        file_name?: unknown;
      };
      let tables: Array<{ sheetName: string; rows: unknown[][] }> = [];
      if (Array.isArray(body.sheets)) {
        tables = body.sheets.map((sheet, index) => {
          const record =
            sheet && typeof sheet === 'object'
              ? (sheet as { sheetName?: unknown; name?: unknown; rows?: unknown })
              : {};
          return {
            sheetName:
              typeof record.sheetName === 'string'
                ? record.sheetName
                : typeof record.name === 'string'
                  ? record.name
                  : `Sheet${index + 1}`,
            rows: Array.isArray(record.rows) ? record.rows : [],
          };
        });
      } else {
        const rows = Array.isArray(body.rows)
          ? body.rows
          : Array.isArray(body.table)
            ? body.table
            : null;
        if (rows) {
          tables = [
            {
              sheetName:
                typeof body.sheet_name === 'string' && body.sheet_name.trim()
                  ? body.sheet_name.trim()
                  : 'Sheet1',
              rows,
            },
          ];
        }
      }
      if (tables.length === 0) {
        return NextResponse.json({ error: '缺少导入数据' }, { status: 400 });
      }
      const result = await importPipeTables(tables, {
        fileName: typeof body.file_name === 'string' ? body.file_name : undefined,
      });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: '仅支持 Excel 文件或 JSON 表格数据' }, { status: 400 });
  } catch (error) {
    const message = errorMessageOf(error);
    return NextResponse.json(
      { error: message },
      { status: isClientInputError(message) ? 400 : 500 },
    );
  }
}
