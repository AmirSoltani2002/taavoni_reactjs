import { usePermissions } from "@/hooks/usePermissions"
import type { Action } from "@/lib/access"

import {
  type CellContext,
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type RowData,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table"
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Pencil, Trash2, ArrowUpDown, ArrowUp, ArrowDown, MoreHorizontal, FileSpreadsheet } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { deleteTableRow, updateTableRow } from "@/general";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

declare module '@tanstack/react-table' {
  interface ColumnMeta<TData extends RowData, TValue> {
    exportNumber?: (context: CellContext<TData, TValue>) => number | null | undefined;
  }
}

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  tableName?: string;
  onRefresh?: () => void;
  editComponent?: React.ComponentType<{ initialValues: any; onSubmit: (values: any) => void; isEdit?: boolean }>;
  onClickRow?: (row: TData) => void;
  disableEdit?: (row: TData) => boolean;
  disableDelete?: (row: TData) => boolean;
  options?: {
    disabled?: boolean;
    action?: Action;
    title: string | React.ReactNode;
    onClick: (row: TData) => void;
  }[] | ((row: TData) => {
    disabled?: boolean;
    action?: Action;
    title: string | React.ReactNode;
    onClick: (row: TData) => void;
  }[])
  _showDeleteButton?: boolean;
  errorMessage?: string | null;
  exportFileName?: string;
}


export function DataTable<TData extends { id?: number }, TValue>({
  columns,
  data,
  tableName,
  onRefresh,
  editComponent: EditComponent,
  onClickRow,
  options,
  disableEdit,
  disableDelete,
  _showDeleteButton = true,
  errorMessage,
  exportFileName,
}: DataTableProps<TData, TValue>) {
  const { can } = usePermissions()
  const disabled = (option: { disabled?: boolean; action?: Action }) =>
    option.disabled || (option.action && !can(option.action))
  const tableRef = useRef<HTMLTableElement>(null);
  // Add actions column if tableName and id are present
  const hasId = data.length > 0 && data[0].id !== undefined;
  const [deleteRow, setDeleteRow] = useState<TData | null>(null);
  const [editRow, setEditRow] = useState<TData | null>(null);
  const EditElement = useMemo(() => {
    if(!EditComponent || !editRow || disableEdit?.(editRow)){
      return undefined;
    } else {
      return <div className="fixed overflow-auto inset-0 z-50 flex items-center justify-center bg-black/40" 
        onClick={(e) => {
          e.stopPropagation();
          if(e.target === e.currentTarget){
            setEditRow(null);
          }
        }}>
          <div className="bg-white rounded-lg shadow-lg p-6 w-full max-w-lg relative">
            <Button className="absolute left-2 top-2" size="icon" variant="ghost" onClick={() => setEditRow(null)}>✕</Button>
            <EditComponent
              initialValues={editRow}
              isEdit
              onSubmit={async (values: any) => {
                if (tableName && editRow.id) {
                  await updateTableRow(tableName, editRow.id, values, () => {
                    if (onRefresh) onRefresh();
                    setEditRow(null);
                  });
                }
              }}
            />
          </div>
        </div>;
    }
  }, [EditComponent, editRow, disableEdit]);
  const [sorting, setSorting] = useState<SortingState>([]);

  // Enable sorting for all columns by default, except actions column
  const columnsWithSorting = useMemo(() => {
    return columns.map((col) => {
      // If column already has enableSorting set, respect it
      if (col.enableSorting === false) {
        return col;
      }
      // Enable sorting by default for all columns
      return {
        ...col,
        enableSorting: col.enableSorting !== undefined ? col.enableSorting : true,
      };
    });
  }, [columns]);

  // Component for actions cell with popover state
  const ActionsCell = ({ row }: { row: any }) => {
    const [popoverOpen, setPopoverOpen] = useState(false);
    const rowOptions = typeof options === 'function' ? options(row.original) : options;
    const totalActions = (EditComponent ? 1 : 0) + (rowOptions?.length || 0) + (_showDeleteButton ? 1 : 0);
    const showMenu = totalActions > 1;
    
    return (
      <div className="flex gap-2" onClick={event => event.stopPropagation()}>
        {!showMenu ? (
          // Show buttons directly if only one action
          <>
            {EditComponent && (
              <>
                <Button disabled={disableEdit?.(row.original)} aria-label="ویرایش" size="sm" variant="outline" onClick={(e) => {
                  e.stopPropagation();
                  setEditRow(row.original);
                }}><Pencil /></Button>
                {editRow && editRow.id === row.original.id && EditElement}
              </>
            )}
            {rowOptions && rowOptions.map((op, index) => (
              <Button 
                key={index}
                disabled={disabled(op)}
                size="sm" 
                variant="outline" 
                onClick={(e) => {
                  e.stopPropagation();
                  op.onClick(row.original);
                }}
              >
                {op.title}
              </Button>
            ))}
            {_showDeleteButton && <Button disabled={disableDelete?.(row.original)} aria-label="حذف" size="sm" variant="destructive" onClick={(e) => {
              e.stopPropagation();
              setDeleteRow(row.original);
            }}><Trash2 /></Button>}
          </>
        ) : (
          // Show three dots menu if multiple actions
          <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
            <PopoverTrigger asChild>
              <Button aria-label="عملیات" size="sm" variant="outline" onClick={(e) => e.stopPropagation()}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-48 p-1" align="end">
              <div className="space-y-1">
                {EditComponent && (
                  <Button 
                    variant="ghost"
                    disabled={disableEdit?.(row.original)}
                    className="w-full justify-start"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditRow(row.original);
                      setPopoverOpen(false);
                    }}
                  >
                    <Pencil className="h-4 w-4 ml-2" />
                    ویرایش
                  </Button>
                )}
                {rowOptions && rowOptions.map((op, index) => (
                  <Button 
                    key={index}
                    disabled={disabled(op)}
                    variant="ghost"
                    className="w-full justify-start"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      op.onClick(row.original);
                      setPopoverOpen(false);
                    }}
                  >
                    {op.title}
                  </Button>
                ))}
                {_showDeleteButton && (
                  <Button 
                    variant="ghost"
                    disabled={disableDelete?.(row.original)}
                    className="w-full justify-start text-destructive hover:text-destructive"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteRow(row.original);
                      setPopoverOpen(false);
                    }}
                  >
                    <Trash2 className="h-4 w-4 ml-2" />
                    حذف
                  </Button>
                )}
              </div>
            </PopoverContent>
          </Popover>
        )}
        {editRow && editRow.id === row.original.id && EditElement}
      </div>
    );
  };

  const allColumns = hasId && tableName && (_showDeleteButton || options || EditComponent)
    ? [
        ...columnsWithSorting,
        {
          id: "actions",
          header: "عملیات",
          enableSorting: false, // Actions column should not be sortable
          cell: ({ row }: any) => <ActionsCell row={row} />,
        } as ColumnDef<TData, TValue>,
      ]
    : columnsWithSorting;

  const table = useReactTable({
    data,
    columns: allColumns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    onSortingChange: setSorting,
    state: {
      sorting,
    },
  });
  const handleExport = async () => {
    const element = tableRef.current;
    if (!element || !table.getRowModel().rows.length || !exportFileName) return;
    const displayedText = (cell: HTMLTableCellElement) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const exportableCells = (cells: HTMLCollectionOf<HTMLTableCellElement>) =>
      Array.from(cells).filter(cell => cell.dataset.exportColumn !== 'actions');
    const headers = exportableCells(element.tHead?.rows[0]?.cells ?? element.rows[0].cells).map(displayedText);
    const rows = table.getRowModel().rows.map((row, rowIndex) => {
      const displayedCells = exportableCells(element.tBodies[0].rows[rowIndex].cells);
      return row.getVisibleCells().filter(cell => cell.column.id !== 'actions').map((cell, cellIndex) => {
        const exportNumber = cell.column.columnDef.meta?.exportNumber;
        return exportNumber ? exportNumber(cell.getContext()) ?? '' : displayedText(displayedCells[cellIndex]);
      });
    });

    try {
      const { default: writeExcelFile } = await import('write-excel-file/browser');
      await writeExcelFile([headers, ...rows], { rightToLeft: true }).toFile(exportFileName);
    } catch {
      toast.error('دریافت فایل اکسل انجام نشد');
    }
  };
  const HEADER_COLOR = 'slate';
  return (
    <div className="overflow-hidden rounded-md border">
      {exportFileName && <div className="flex justify-end border-b p-3">
        <Button type="button" variant="outline" className="gap-2" disabled={!table.getRowModel().rows.length || !!errorMessage} onClick={() => void handleExport()}>
          <FileSpreadsheet className="h-4 w-4" />
          دریافت در قالب اکسل
        </Button>
      </div>}
      <Table ref={tableRef}>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => {
                const canSort = header.column.getCanSort();
                const isSorted = header.column.getIsSorted();
                return (
                  <TableHead 
                    key={header.id} 
                    data-export-column={header.column.id}
                    className={cn(
                      "text-start",
                      canSort && "cursor-pointer select-none hover:bg-slate-100"
                    )}
                    onClick={() => {
                      if (canSort) {
                        const currentSort = header.column.getIsSorted();
                        if (currentSort === false) {
                          header.column.toggleSorting(false);
                        } else if (currentSort === 'asc') {
                          header.column.toggleSorting(true);
                        } else {
                          header.column.clearSorting();
                        }
                      }
                    }}
                  >
                    {header.isPlaceholder ? null : (
                      <div className="flex items-center gap-2">
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                        {canSort && (
                          <span className="text-slate-400">
                            {isSorted === 'asc' ? (
                              <ArrowUp className="h-4 w-4" />
                            ) : isSorted === 'desc' ? (
                              <ArrowDown className="h-4 w-4" />
                            ) : (
                              <ArrowUpDown className="h-4 w-4 opacity-50" />
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows?.length ? (
            table.getRowModel().rows.map((row) => (
              <ContextMenu key={row.id}>
                <ContextMenuTrigger asChild>
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && "selected"}
                    className={cn(
                      `bg-${HEADER_COLOR}-100 hover:bg-${HEADER_COLOR}-200`,
                      (onClickRow || options) ? 'cursor-pointer' : '',
                      // Check if row has isConfirmed property and it's true
                      (row.original as any)?.isConfirmed === true && 'bg-green-50 hover:bg-green-100',
                      (row.original as any)?.isConfirmed === false && 'bg-red-50 hover:bg-red-100',
                    )}
                    aria-label="مشاهده"
                    onClick={() => {
                      if(onClickRow){
                        onClickRow(row.original)
                      }
                    }}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} data-export-column={cell.column.id}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  {EditComponent && (
                    <ContextMenuItem disabled={disableEdit?.(row.original)} onClick={(e) => {
                      e.stopPropagation();
                      setEditRow(row.original);
                    }}>ویرایش</ContextMenuItem>
                  )}
                  {EditElement}
                  {_showDeleteButton && <ContextMenuItem disabled={disableDelete?.(row.original)} className="text-red-600 data-[disabled]:grayscale" onClick={(e) => {
                    e.stopPropagation();
                    setDeleteRow(row.original);
                  }}>
                    حذف
                  </ContextMenuItem>}
                  {options && (typeof options === 'function'
                    ? options(row.original).map((op, index) => (
                        <ContextMenuItem disabled={disabled(op)} className="data-[disabled]:grayscale" key={index} onClick={(e) => {
                          e.stopPropagation();
                          op.onClick(row.original);
                        }}>
                          {op.title}
                        </ContextMenuItem>
                      ))
                    : options.map((op, index) => (
                        <ContextMenuItem disabled={disabled(op)} className="data-[disabled]:grayscale" key={index} onClick={(e) => {
                          e.stopPropagation();
                          op.onClick(row.original);
                        }}>
                          {op.title}
                        </ContextMenuItem>
                      ))
                  )}
                </ContextMenuContent>
              </ContextMenu>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={allColumns.length} className="h-24 text-center">
                {errorMessage ? (
                  <div className="text-red-600 font-medium px-4 py-2 max-h-32 overflow-y-auto break-words whitespace-pre-wrap">
                    {typeof errorMessage === 'string' ? errorMessage : String(errorMessage)}
                  </div>
                ) : (
                  "نتیجه ای یافت نشد."
                )}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {(tableName && deleteRow && !disableDelete?.(deleteRow)) && <Dialog open>
        <DialogContent showCloseButton>
          <DialogTitle>حذف رکورد</DialogTitle>
          <div>آیا مطمئن هستید؟</div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setDeleteRow(null)}>انصراف</Button>
            <Button variant="destructive" onClick={async () => {
              await deleteTableRow(tableName, deleteRow.id!);
              setDeleteRow(null);
              if (onRefresh) onRefresh();
            }}>حذف</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </div>
  );
}
