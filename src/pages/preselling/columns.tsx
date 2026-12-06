import { type ColumnDef } from "@tanstack/react-table"
import type { User } from "../users/columns"
import type { Project } from "../projects/columns"

export type PreSelling = {
    id?: number;
    userId?: number;
    projectId?: number;
    area?: number;
    totalPrice?: number;
    createdAt?: string;
    updatedAt?: string;
    user?: User;
    project?: Project;
}

export const columns: ColumnDef<PreSelling>[] = [
    {
        accessorKey: "id",
        header: "شناسه",
    },
    {
        accessorKey: "project",
        header: "پروژه",
        cell: ({ row }) => {
            const project = row.original.project;
            return project?.name || 'بدون پروژه';
        }
    },
    {
        accessorKey: "area",
        header: "مساحت (متر مربع)",
        meta: { exportNumber: ({ row }) => row.original.area ?? null },
        cell: ({ cell }) => {
            const value = cell.getValue() as number | undefined;
            return value ? value.toLocaleString('fa-IR') : '0';
        }
    },
    {
        accessorKey: "totalPrice",
        header: "قیمت کل (تومان)",
        meta: { exportNumber: ({ row }) => row.original.totalPrice ?? null },
        cell: ({ cell }) => {
            const value = cell.getValue() as number | undefined;
            return value ? value.toLocaleString('fa-IR') : '0';
        }
    },
]

export const listColumns: ColumnDef<PreSelling>[] = [
    {
        id: "userName",
        accessorFn: row => `${row.user?.name || ''} ${row.user?.lastName || ''}`.trim(),
        header: "نام کاربر",
        cell: ({ getValue }) => (getValue() as string) || '-',
    },
    ...columns.slice(1),
]

