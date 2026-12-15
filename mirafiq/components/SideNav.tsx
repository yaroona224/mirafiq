"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMyProfile } from "@/lib/useMyProfile";
import { ROLE_LABELS, type UserRole } from "@/lib/types";

type Item = { href: string; label: string; roles?: UserRole[] };

/** roles فارغة = يشوفها الكل. */
const ITEMS: Item[] = [
  { href: "/tasks", label: "المهام" },
  { href: "/sites", label: "المشاريع" },
  {
    href: "/employees",
    label: "الموظفون",
    roles: ["admin", "supervisor", "maintenance_manager", "quality"],
  },
  { href: "/services", label: "الخدمات", roles: ["admin", "sales", "quality"] },
  { href: "/users", label: "المستخدمون", roles: ["admin"] },
  { href: "/brand", label: "الهوية", roles: ["admin"] },
  { href: "/design", label: "المكوّنات", roles: ["admin"] },
  { href: "/settings", label: "المظهر" },
];

export function SideNav() {
  const pathname = usePathname();
  const { role } = useMyProfile();

  // بدون دور معروف (قبل الترحيل أو قبل الربط) تظهر القائمة كاملة كما كانت.
  const visible = ITEMS.filter((item) => !item.roles || !role || item.roles.includes(role));

  return (
    <nav className="side" aria-label="أقسام النظام">
      {role ? <span className="nav-role">{ROLE_LABELS[role]}</span> : null}
      {visible.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            className="nav"
            aria-current={active ? "page" : undefined}
          >
            <span className="nav-dot" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
