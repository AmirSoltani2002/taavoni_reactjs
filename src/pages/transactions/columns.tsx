import type { Action } from "@/lib/access"
import { type ColumnDef, type Row } from "@tanstack/react-table"
import { Download, Eye, CheckCircle2, Pencil, XCircle } from "lucide-react"
import { updateTableRow } from "@/general"
import { api_base_url } from "@/config"
import { toast } from "sonner"
import type { User } from "../users/columns"
import type { SubProject } from "../projects/columns"
import type { PreSelling } from "../preselling/columns"
import { Badge } from "@/components/ui/badge"
import type { ReactNode } from "react"

export type Transaction = {
    id?: number;
    userId?: number;
    presellingId?: number;
    amount?: number;
    bank?: string | null;
    targetBank?: string | null;
    number?: string | null;
    document?: string;
    detail?: string;
    date?: string | null;
    isConfirmed?: boolean;
    createdAt?: string;
    updatedAt?: string;
    user?: User;
    preselling?: PreSelling;
}

export type FinalTransaction = {
    id?: number;
    userId?: number;
    subProjectId?: number;
    amount?: number;
    bank?: string | null;
    targetBank?: string | null;
    number?: string | null;
    document?: string;
    detail?: string;
    date?: string | null;
    isConfirmed?: boolean;
    createdAt?: string;
    updatedAt?: string;
    user?: User;
    subProject?: SubProject;
}

type TransactionWithUser = {
    userId?: number;
    user?: User;
}

const persianUserCollator = new Intl.Collator('fa-IR', {
    usage: 'sort',
    sensitivity: 'base',
});

const getUserDisplayName = (user?: User) =>
    `${user?.name || ''} ${user?.lastName || ''}`.trim();

const compareTransactionUsers = <T extends TransactionWithUser>(rowA: Row<T>, rowB: Row<T>) => {
    const nameComparison = persianUserCollator.compare(
        getUserDisplayName(rowA.original.user),
        getUserDisplayName(rowB.original.user),
    );
    if (nameComparison !== 0) return nameComparison;

    const userIdA = rowA.original.user?.id ?? rowA.original.userId;
    const userIdB = rowB.original.user?.id ?? rowB.original.userId;
    if (userIdA === userIdB) return 0;
    if (userIdA === undefined) return 1;
    if (userIdB === undefined) return -1;
    return userIdA - userIdB;
};

export const getColumns = (): ColumnDef<Transaction>[] => {
    const baseColumns: ColumnDef<Transaction>[] = [
    {
        accessorKey: "isConfirmed",
        header: "وضعیت",
        cell: ({ row }) => {
            const isConfirmed = row.original.isConfirmed ?? false;
            return (
                <Badge 
                    variant={isConfirmed ? "default" : "destructive"}
                    className={isConfirmed ? "bg-green-500 text-white" : "bg-red-500 text-white"}
                >
                    {isConfirmed ? (
                        <>
                            <CheckCircle2 className="w-3 h-3 ml-1" />
                            تایید شده
                        </>
                    ) : (
                        <>
                            <XCircle className="w-3 h-3 ml-1" />
                            تایید نشده
                        </>
                    )}
                </Badge>
            );
        }
    },
    {
        accessorKey: "user",
        header: "کاربر",
        sortingFn: compareTransactionUsers,
        cell: ({ row }) => {
            const user = row.original.user;
            if (!user) return "-";
            return `${user.name || ''} ${user.lastName || ''}`.trim() || "-";
        }
    },
    {
        header: "پروژه",
        accessorFn: (row) => {
            const preselling = row.preselling;
            const project = preselling?.project;
            return project?.name || "";
        },
        cell: ({ row }) => {
            const preselling = row.original.preselling;
            const project = preselling?.project;
            if (!project) return "-";
            return project.name || "-";
        }
    },
    {
        accessorKey: "date",
        header: "تاریخ پرداخت",
        cell: ({ cell }) => {
            const value = cell.getValue() as string;
            if (!value) return "-";
            try {
                return new Date(value).toLocaleDateString('fa-IR');
            } catch {
                return value;
            }
        }
    },
    {
        accessorKey: "amount",
        header: "مبلغ",
        meta: { exportNumber: ({ row }) => row.original.amount ?? null },
        cell: ({ cell }) => {
            const value = cell.getValue() as number;
            return value ? `${value.toLocaleString('fa-IR')} ریال` : "-";
        }
    },
    {
        accessorKey: "bank",
        header: "بانک مبدا",
    },
    {
        accessorKey: "targetBank",
        header: "بانک مقصد",
    },
    {
        accessorKey: "number",
        header: "شماره تراکنش",
    },
    {
        accessorKey: "detail",
        header: "جزئیات",
        cell: ({ cell }) => {
            const value = cell.getValue() as string;
            return value ? (value.length > 50 ? value.substring(0, 50) + "..." : value) : "-";
        }
    },
    ];

    return baseColumns;
};

export const getTransactionOptions = (onRefresh?: () => void, userInfo?: User, onEdit?: (transaction: Transaction) => void): ((transaction: Transaction) => { action?: Action; title: string | ReactNode; onClick: () => void }[]) => {
    const handleToggleConfirmation = async (transaction: Transaction, confirm: boolean) => {
        if (!transaction.id) return;
        
        updateTableRow('transaction', transaction.id, { isConfirmed: confirm }, (data) => {
            if (data && data.id) {
                toast.success(confirm ? 'تراکنش تایید شد' : 'تراکنش رد شد');
                if (onRefresh) {
                    onRefresh();
                }
            }
        });
    };

    const handleDownload = async (transaction: Transaction) => {
        const documentFilename = transaction.document;
        const transactionId = transaction.id;
        if (!documentFilename || !transactionId) {
            toast.error('فایل موجود نیست');
            return;
        }

        try {
            const resp = await fetch(`${api_base_url}/transaction/download/${transactionId}`, {
                credentials: 'include',
                method: 'GET',
                headers: {
                }
            });
            
            if (resp.ok) {
                const blob = await resp.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                
                // Get filename from Content-Disposition header or use document filename
                const contentDisposition = resp.headers.get('Content-Disposition');
                let downloadFilename = documentFilename;
                if (contentDisposition) {
                    const filenameMatch = contentDisposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
                    if (filenameMatch && filenameMatch[1]) {
                        downloadFilename = filenameMatch[1].replace(/['"]/g, '');
                    }
                }
                
                a.download = downloadFilename;
                document.body.appendChild(a);
                a.click();
                window.URL.revokeObjectURL(url);
                document.body.removeChild(a);
            } else {
                const err = await resp.json();
                toast.error(err.message || 'خطا در دریافت فایل');
            }
        } catch (error: any) {
            console.error('Download error:', error);
            toast.error('خطا در دریافت فایل');
        }
    };

    const handleView = async (transaction: Transaction) => {
        const transactionId = transaction.id;
        if (!transactionId) {
            toast.error('فایل موجود نیست');
            return;
        }

        try {
            const resp = await fetch(`${api_base_url}/transaction/download/${transactionId}`, {
                credentials: 'include',
                method: 'GET',
                headers: {
                }
            });
            
            if (resp.ok) {
                const blob = await resp.blob();
                const url = window.URL.createObjectURL(blob);
                window.open(url, '_blank');
                // Clean up the URL after a delay
                setTimeout(() => window.URL.revokeObjectURL(url), 100);
            } else {
                const err = await resp.json();
                toast.error(err.message || 'خطا در مشاهده فایل');
            }
        } catch (error: any) {
            console.error('View error:', error);
            toast.error('خطا در مشاهده فایل');
        }
    };

    return (transaction: Transaction) => {
        const isConfirmed = transaction.isConfirmed ?? false;
        const hasDocument = transaction.document && transaction.id;
        const options: { action?: Action; title: string | ReactNode; onClick: () => void }[] = [];
        
        // Add document view/download options if document exists
        if (hasDocument) {
            options.push({
                title: (
                    <>
                        <Eye className="w-4 h-4 ml-1 inline" />
                        مشاهده مستندات
                    </>
                ),
                onClick: () => handleView(transaction)
            });
            options.push({
                title: (
                    <>
                        <Download className="w-4 h-4 ml-1 inline" />
                        دریافت مستندات
                    </>
                ),
                onClick: () => handleDownload(transaction)
            });
        }
        
        // Add confirmation options for admins
        const isAdmin = ['admin', 'system'].includes(userInfo?.type || '');
        if (isAdmin) {
            if (onEdit) {
                options.push({
                    title: (
                        <>
                            <Pencil className="w-4 h-4 ml-1 inline" />
                            ویرایش تراکنش
                        </>
                    ),
                    action: "payments.manage",
                    onClick: () => onEdit(transaction)
                });
            }
            if (!isConfirmed) {
                options.push({
                    title: (
                        <>
                            <CheckCircle2 className="w-4 h-4 ml-1 inline" />
                            تایید
                        </>
                    ),
                    action: "payments.approve",
                    onClick: () => handleToggleConfirmation(transaction, true)
                });
            } else {
                options.push({
                    title: (
                        <>
                            <XCircle className="w-4 h-4 ml-1 inline" />
                            رد تایید
                        </>
                    ),
                    action: "payments.approve",
                    onClick: () => handleToggleConfirmation(transaction, false)
                });
            }
        }
        
        return options;
    };
};

// Export default columns for backward compatibility (non-admin)
export const columns: ColumnDef<Transaction>[] = getColumns();

export const getFinalTransactionColumns = (): ColumnDef<FinalTransaction>[] => {
    return [
        {
            accessorKey: "isConfirmed",
            header: "وضعیت",
            cell: ({ row }) => {
                const isConfirmed = row.original.isConfirmed ?? false;
                return (
                    <Badge 
                        variant={isConfirmed ? "default" : "destructive"}
                        className={isConfirmed ? "bg-green-500 text-white" : "bg-red-500 text-white"}
                    >
                        {isConfirmed ? (
                            <>
                                <CheckCircle2 className="w-3 h-3 ml-1" />
                                تایید شده
                            </>
                        ) : (
                            <>
                                <XCircle className="w-3 h-3 ml-1" />
                                تایید نشده
                            </>
                        )}
                    </Badge>
                );
            }
        },
        {
            accessorKey: "user",
            header: "کاربر",
            sortingFn: compareTransactionUsers,
            cell: ({ row }) => {
                const user = row.original.user;
                if (!user) return "-";
                return `${user.name || ''} ${user.lastName || ''}`.trim() || "-";
            }
        },
        {
            header: "واحد",
            cell: ({ row }) => {
                const subProject = row.original.subProject;
                if (!subProject) return "-";
                const block = subProject.block;
                const project = block?.project;
                return project && block 
                    ? `${project.name} - ${block.name} - واحد ${subProject.unitNumber || '-'}`
                    : `واحد ${subProject.unitNumber || '-'}`;
            }
        },
        {
            accessorKey: "amount",
            header: "مبلغ",
            meta: { exportNumber: ({ row }) => row.original.amount ?? null },
            cell: ({ cell }) => {
                const value = cell.getValue() as number;
                return value ? `${value.toLocaleString('fa-IR')} ریال` : "-";
            }
        },
        {
            accessorKey: "bank",
            header: "بانک مبدا",
        },
        {
            accessorKey: "targetBank",
            header: "بانک مقصد",
        },
        {
            accessorKey: "number",
            header: "شماره تراکنش",
        },
        {
            accessorKey: "detail",
            header: "جزئیات",
            cell: ({ cell }) => {
                const value = cell.getValue() as string;
                return value ? (value.length > 50 ? value.substring(0, 50) + "..." : value) : "-";
            }
        },
        {
            accessorKey: "date",
            header: "تاریخ",
            cell: ({ cell }) => {
                const value = cell.getValue() as string;
                if (!value) return "-";
                try {
                    return new Date(value).toLocaleDateString('fa-IR');
                } catch {
                    return value;
                }
            }
        },
    ];
};

export const getFinalTransactionOptions = (onRefresh?: () => void, userInfo?: User, onEdit?: (transaction: FinalTransaction) => void): ((transaction: FinalTransaction) => { action?: Action; title: string | ReactNode; onClick: () => void }[]) => {
    const handleDownload = async (transaction: FinalTransaction) => {
        const documentFilename = transaction.document;
        const transactionId = transaction.id;
        if (!documentFilename || !transactionId) {
            toast.error('فایل موجود نیست');
            return;
        }

        try {
            const resp = await fetch(`${api_base_url}/final-transaction/download/${transactionId}`, {
                credentials: 'include',
                method: 'GET',
                headers: {
                }
            });
            
            if (resp.ok) {
                const blob = await resp.blob();
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                
                const contentDisposition = resp.headers.get('Content-Disposition');
                let downloadFilename = documentFilename;
                if (contentDisposition) {
                    const filenameMatch = contentDisposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
                    if (filenameMatch && filenameMatch[1]) {
                        downloadFilename = filenameMatch[1].replace(/['"]/g, '');
                    }
                }
                
                a.download = downloadFilename;
                document.body.appendChild(a);
                a.click();
                window.URL.revokeObjectURL(url);
                document.body.removeChild(a);
            } else {
                const err = await resp.json();
                toast.error(err.message || 'خطا در دریافت فایل');
            }
        } catch (error: any) {
            console.error('Download error:', error);
            toast.error('خطا در دریافت فایل');
        }
    };

    const handleView = async (transaction: FinalTransaction) => {
        const transactionId = transaction.id;
        if (!transactionId) {
            toast.error('فایل موجود نیست');
            return;
        }

        try {
            const resp = await fetch(`${api_base_url}/final-transaction/download/${transactionId}`, {
                credentials: 'include',
                method: 'GET',
                headers: {
                }
            });
            
            if (resp.ok) {
                const blob = await resp.blob();
                const url = window.URL.createObjectURL(blob);
                window.open(url, '_blank');
                setTimeout(() => window.URL.revokeObjectURL(url), 100);
            } else {
                const err = await resp.json();
                toast.error(err.message || 'خطا در مشاهده فایل');
            }
        } catch (error: any) {
            console.error('View error:', error);
            toast.error('خطا در مشاهده فایل');
        }
    };

    const handleToggleConfirmation = async (transaction: FinalTransaction, confirm: boolean) => {
        if (!transaction.id) return;
        
        updateTableRow('final-transaction', transaction.id, { isConfirmed: confirm }, (data) => {
            if (data && data.id) {
                toast.success(confirm ? 'تراکنش تایید شد' : 'تراکنش رد شد');
                if (onRefresh) {
                    onRefresh();
                }
            }
        });
    };

    return (transaction: FinalTransaction) => {
        const isConfirmed = transaction.isConfirmed ?? false;
        const hasDocument = transaction.document && transaction.id;
        const options: { action?: Action; title: string | ReactNode; onClick: () => void }[] = [];
        
        if (hasDocument) {
            options.push({
                title: (
                    <>
                        <Eye className="w-4 h-4 ml-1 inline" />
                        مشاهده مستندات
                    </>
                ),
                onClick: () => handleView(transaction)
            });
            options.push({
                title: (
                    <>
                        <Download className="w-4 h-4 ml-1 inline" />
                        دریافت مستندات
                    </>
                ),
                onClick: () => handleDownload(transaction)
            });
        }
        
        // Add confirmation options for admins
        const isAdmin = ['admin', 'system'].includes(userInfo?.type || '');
        if (isAdmin) {
            if (onEdit) {
                options.push({
                    title: (
                        <>
                            <Pencil className="w-4 h-4 ml-1 inline" />
                            ویرایش تراکنش
                        </>
                    ),
                    action: "payments.manage",
                    onClick: () => onEdit(transaction)
                });
            }
            if (!isConfirmed) {
                options.push({
                    title: (
                        <>
                            <CheckCircle2 className="w-4 h-4 ml-1 inline" />
                            تایید
                        </>
                    ),
                    action: "payments.approve",
                    onClick: () => handleToggleConfirmation(transaction, true)
                });
            } else {
                options.push({
                    title: (
                        <>
                            <XCircle className="w-4 h-4 ml-1 inline" />
                            رد تایید
                        </>
                    ),
                    action: "payments.approve",
                    onClick: () => handleToggleConfirmation(transaction, false)
                });
            }
        }
        
        return options;
    };
};
