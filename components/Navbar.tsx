'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
  { href: '/todos', label: '✅ 点检待办' },
  { href: '/database', label: '🗄️ 数据库' },
  { href: '/knowledge', label: '📚 知识库' },
  { href: '/projects', label: '🔧 检修项目' },
] as const;

export default function Navbar() {
  const pathname = usePathname();

  return (
    <nav className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:px-6 lg:px-8">
        <Link
          href="/todos"
          className="mr-3 hidden shrink-0 text-sm font-semibold tracking-tight text-slate-900 sm:block"
        >
          宝钢除尘智能点检
        </Link>

        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
