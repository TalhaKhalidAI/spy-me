import React from 'react';
import { DataGridTable, type DataGridColumn, type DataGridTableProps } from '../../../components/DataGridTable';

// #region types
export interface TableColumn<T = any> {
  key: string;
  label: string;
  render?: (value: any, row: T) => React.ReactNode;
  sortable?: boolean;
  searchable?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: string | number;
  hideOnMobile?: boolean;
  groupable?: boolean;
  filterable?: boolean;
  getValue?: (row: T) => any;
}

export interface TableAction<T = any> {
  label?: string;
  icon?: React.ReactNode;
  onClick: (row: T, index: number) => void;
  title?: string;
  variant?: 'info' | 'warning' | 'error' | 'success' | 'primary' | 'ghost' | 'default';
  size?: 'xs' | 'sm' | 'md';
  showOnHover?: boolean;
  disabled?: (row: T) => boolean;
  render?: (row: T, index: number) => React.ReactNode;
}

export interface TableProps<T = any> extends DataGridTableProps<T> {
  columns: TableColumn<T>[];
  themeAware?: boolean;
  headerClassName?: string;
  headerTextClassName?: string;
  rowClassName?: string;
  cellClassName?: string;
  maxHeight?: string | number;
  fillHeight?: boolean;
}
// #endregion

// #region component
export const Table = <T extends Record<string, any>>({
  columns,
  data = [],
  themeMode = 'dark',
  ...rest
}: TableProps<T>): JSX.Element => {
  return (
    <DataGridTable<T>
      columns={columns as DataGridColumn<T>[]}
      data={data}
      themeMode={themeMode}
      {...rest}
    />
  );
};
// #endregion

export default Table;