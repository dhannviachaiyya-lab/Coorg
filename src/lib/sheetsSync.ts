import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import {
  ActivityLog,
  Approval,
  AppUser,
  CreditNote,
  Order,
  Product,
  ROLE_DISPLAY_LABEL,
  StockMovement,
} from '../types';
import { auth } from './firebase';

export const SHEETS_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
] as const;

export const SHEET_TABS = [
  'Users',
  'Products',
  'Orders',
  'Returns',
  'StockMovements',
  'Approvals',
  'ActivityLog',
] as const;

export type SheetTabName = (typeof SHEET_TABS)[number];

export interface SyncPayload {
  users: AppUser[];
  products: Product[];
  orders: Order[];
  creditNotes: CreditNote[];
  stockMovements: StockMovement[];
  approvals: Approval[];
  activityLog: ActivityLog[];
}

export async function requestSheetsAccessToken(): Promise<string> {
  const provider = new GoogleAuthProvider();
  for (const scope of SHEETS_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'consent' });
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken;
  if (!token) {
    throw new Error('Google did not return an OAuth access token for Sheets access.');
  }
  return token;
}

async function sheetsFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error('Google Sheets session expired or access was revoked. Click Reconnect.');
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Sheets API error (${res.status}): ${text.slice(0, 200)}`);
  }
  return res;
}

export async function ensureSpreadsheet(
  token: string,
  existingId?: string
): Promise<string> {
  if (existingId) {
    try {
      const checkRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(existingId)}?fields=spreadsheetId,sheets.properties.title`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (checkRes.status === 401 || checkRes.status === 403) {
        throw new Error('Google Sheets session expired or access was revoked. Click Reconnect.');
      }
      if (checkRes.ok) {
        const meta = (await checkRes.json()) as {
          spreadsheetId: string;
          sheets?: { properties?: { title?: string } }[];
        };
        const existingTitles = new Set(
          (meta.sheets || []).map((s) => s.properties?.title || '')
        );
        const missing = SHEET_TABS.filter((t) => !existingTitles.has(t));
        if (missing.length > 0) {
          await sheetsFetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(existingId)}:batchUpdate`,
            token,
            {
              method: 'POST',
              body: JSON.stringify({
                requests: missing.map((title) => ({
                  addSheet: { properties: { title } },
                })),
              }),
            }
          );
        }
        return meta.spreadsheetId;
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('session expired')) {
        throw err;
      }
    }
  }

  // Create a new "Coorg Data" spreadsheet with all 7 required tabs
  const createRes = await sheetsFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: 'Coorg Data' },
      sheets: SHEET_TABS.map((title) => ({ properties: { title } })),
    }),
  });
  const created = (await createRes.json()) as { spreadsheetId: string };
  return created.spreadsheetId;
}

function buildRowsForTab(tab: SheetTabName, data: SyncPayload): (string | number | boolean)[][] {
  switch (tab) {
    case 'Users':
      // Exact required headers: Email, Name, Role, Status, Assigned_Region, Created_At
      return [
        ['Email', 'Name', 'Role', 'Status', 'Assigned_Region', 'Created_At'],
        ...data.users.map((u) => [
          u.email,
          u.name,
          ROLE_DISPLAY_LABEL[u.role] || u.role,
          u.status,
          u.assignedRegion || '',
          u.createdAt,
        ]),
      ];
    case 'Products':
      return [
        ['ID', 'Name', 'Category', 'Price', 'Cost', 'Stock', 'Status', 'Image_URL'],
        ...data.products.map((p) => [
          p.id,
          p.name,
          p.category,
          p.price,
          p.cost,
          p.stock,
          p.status,
          p.imageUrl || '',
        ]),
      ];
    case 'Orders':
      return [
        ['Order_ID', 'Invoice_No', 'Customer_Type', 'Customer_Name', 'GSTIN', 'Total', 'Payment_Terms', 'Payment_Status', 'Status', 'Due_Date', 'Created_At'],
        ...data.orders.map((o) => [
          o.id,
          o.invoiceNo,
          o.customerType,
          o.customerName,
          o.customerGstin || '',
          o.total,
          o.paymentTerms,
          o.paymentStatus,
          o.status,
          o.dueDate,
          o.createdAt,
        ]),
      ];
    case 'Returns':
      return [
        ['Credit_Note_ID', 'Invoice_No', 'Reason', 'Amount', 'Restocked', 'Created_At'],
        ...data.creditNotes.map((cn) => [
          cn.id,
          cn.invoiceNo,
          cn.reason,
          cn.amount,
          cn.restocked ? 'Yes' : 'No',
          cn.createdAt,
        ]),
      ];
    case 'StockMovements':
      return [
        ['Movement_ID', 'Product_ID', 'Product_Name', 'Change', 'Reason', 'Requested_By', 'Approved_By', 'Status', 'Created_At'],
        ...data.stockMovements.map((m) => [
          m.id,
          m.productId,
          m.productName || '',
          m.change,
          m.reason,
          m.requestedBy,
          m.approvedBy || '',
          m.status,
          m.createdAt,
        ]),
      ];
    case 'Approvals':
      return [
        ['Approval_ID', 'Type', 'Ref_ID', 'Amount', 'Requested_By', 'Status', 'Decided_By', 'Decided_At', 'Note'],
        ...data.approvals.map((a) => [
          a.id,
          a.type,
          a.refId,
          a.amount,
          a.requestedByName || a.requestedBy,
          a.status,
          a.decidedBy || '',
          a.decidedAt || '',
          a.note || '',
        ]),
      ];
    case 'ActivityLog':
      return [
        ['Log_ID', 'Who', 'Action', 'Details', 'Created_At'],
        ...data.activityLog.map((l) => [l.id, l.who, l.action, l.details, l.createdAt]),
      ];
  }
}

export async function syncAllTabs(
  token: string,
  spreadsheetId: string,
  data: SyncPayload
): Promise<void> {
  const clearRanges = SHEET_TABS.map((t) => `${t}!A1:Z5000`);
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ ranges: clearRanges }),
    }
  );

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: SHEET_TABS.map((tab) => ({
          range: `${tab}!A1`,
          values: buildRowsForTab(tab, data),
        })),
      }),
    }
  );
}
