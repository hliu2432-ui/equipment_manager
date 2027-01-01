-- 清空风机电机三张专用表中的错误数据。
-- 说明：本 SQL 必须人工执行；应用代码不会自动删除任何数据。
-- 建议先备份，再清空后通过 Excel 按正确 Sheet 重新导入。

begin;

delete from public.run_fan_motor_measurement;
delete from public.run_fan_motor_monthly;
delete from public.run_fan_motor_device;

commit;

-- 当前错误原因通常是：
-- 1. 导入了“简单压力容器/储气罐”工作表；
-- 2. 工作表标题中的月份没有被识别。
-- 清空后重新导入风机电机相关 Sheet，导入接口会跳过储气罐等非风机电机工作表。
