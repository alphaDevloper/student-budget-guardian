import { IMAGES } from "@/constants/images";
import { getCategoryById } from "@/data/categories";
import { MonthlyBudget, Transaction } from "@/types/budget";
import { Image } from "react-native";
import {
  calculateBudgetUtilization,
  calculateCategoryBreakdown,
  calculateRemainingBudget,
  calculateTotalExpenses,
  calculateTotalIncome,
} from "./calculations";

export interface ReportMonthOption {
  key: string;
  month: number;
  year: number;
  label: string;
}

export interface MonthlyReportParams {
  month: number;
  year: number;
  expenses: Transaction[];
  incomes: Transaction[];
  monthlyBudget: MonthlyBudget;
  studentName: string;
  currencyPrefix: string;
}

export interface MonthlyReportSummary {
  monthLabel: string;
  totalBudget: number;
  totalExpenses: number;
  totalIncome: number;
  remainingBalance: number;
  utilizationPercent: number;
  transactionCount: number;
  categoryRows: {
    id: string;
    name: string;
    color: string;
    spent: number;
    allocated: number;
    percentageOfSpent: number;
  }[];
  transactions: Transaction[];
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const formatReportMonthLabel = (month: number, year: number): string => {
  const monthName =
    MONTH_NAMES[Math.max(0, Math.min(11, month - 1))] || "Month";
  return `${monthName} ${year}`;
};

export const getAvailableReportMonths = (
  transactions: Transaction[],
): ReportMonthOption[] => {
  const map = new Map<string, ReportMonthOption>();
  const now = new Date();

  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const month = d.getMonth() + 1;
    const year = d.getFullYear();
    const key = `${year}-${String(month).padStart(2, "0")}`;
    map.set(key, {
      key,
      month,
      year,
      label: formatReportMonthLabel(month, year),
    });
  }

  transactions.forEach((tx) => {
    const d = new Date(tx.date);
    if (isNaN(d.getTime())) return;
    const month = d.getMonth() + 1;
    const year = d.getFullYear();
    const key = `${year}-${String(month).padStart(2, "0")}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        month,
        year,
        label: formatReportMonthLabel(month, year),
      });
    }
  });

  return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
};

export const filterTransactionsByMonth = (
  transactions: Transaction[],
  month: number,
  year: number,
): Transaction[] => {
  return transactions.filter((tx) => {
    const d = new Date(tx.date);
    if (isNaN(d.getTime())) return false;
    return d.getMonth() + 1 === month && d.getFullYear() === year;
  });
};

export const buildMonthlyReportSummary = ({
  month,
  year,
  expenses,
  incomes,
  monthlyBudget,
}: Omit<
  MonthlyReportParams,
  "studentName" | "currencyPrefix"
>): MonthlyReportSummary => {
  const monthExpenses = filterTransactionsByMonth(expenses, month, year);
  const monthIncomes = filterTransactionsByMonth(incomes, month, year);

  const totalBudget = monthlyBudget?.totalBudget || 0;
  const totalExpenses = calculateTotalExpenses(monthExpenses);
  const totalIncome = calculateTotalIncome(monthIncomes);
  const remainingBalance = calculateRemainingBudget(totalBudget, totalExpenses);
  const utilizationPercent = calculateBudgetUtilization(
    totalBudget,
    totalExpenses,
  );

  const spendingByCategory = calculateCategoryBreakdown(monthExpenses);
  const categoryIds = new Set<string>(Object.keys(spendingByCategory));
  monthlyBudget?.categoryBudgets?.forEach((cb) => {
    if (cb.allocatedAmount > 0) categoryIds.add(cb.categoryId);
  });

  const categoryRows = Array.from(categoryIds)
    .map((catId) => {
      const cat = getCategoryById(catId);
      const spent = spendingByCategory[catId] || 0;
      const allocated =
        monthlyBudget?.categoryBudgets?.find((cb) => cb.categoryId === catId)
          ?.allocatedAmount || 0;
      const percentageOfSpent =
        totalExpenses > 0 ? Math.round((spent / totalExpenses) * 100) : 0;
      return {
        id: catId,
        name: cat.name,
        color: cat.color,
        spent,
        allocated,
        percentageOfSpent,
      };
    })
    .filter((row) => row.spent > 0 || row.allocated > 0)
    .sort((a, b) => b.spent - a.spent);

  const allMonthTransactions = [...monthExpenses, ...monthIncomes].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  return {
    monthLabel: formatReportMonthLabel(month, year),
    totalBudget,
    totalExpenses,
    totalIncome,
    remainingBalance,
    utilizationPercent,
    transactionCount: allMonthTransactions.length,
    categoryRows,
    transactions: allMonthTransactions,
  };
};

const blobToDataUri = (blob: Blob): Promise<string | null> =>
  new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === "string" ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });

const uint8ArrayToBase64 = (bytes: Uint8Array): string => {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const getAppLogoDataUri = async (): Promise<string | null> => {
  const candidateUris: string[] = [];

  try {
    const resolved = Image.resolveAssetSource?.(IMAGES.appLogo);
    if (resolved?.uri) {
      candidateUris.push(resolved.uri);
      // In Android release builds, resolveAssetSource returns a bare drawable name
      if (!resolved.uri.includes("://")) {
        candidateUris.push(`file:///android_res/drawable/${resolved.uri}.png`);
      }
    }
  } catch {
    // ignore
  }

  try {
    const { Asset } = await import("expo-asset");
    const asset = Asset.fromModule(IMAGES.appLogo);
    await asset.downloadAsync();
    if (asset.localUri) candidateUris.push(asset.localUri);
    if (asset.uri) candidateUris.push(asset.uri);
  } catch {
    // ignore
  }

  // 1. Try reading local file URI via FileSystem legacy API
  for (const uri of candidateUris) {
    if (uri.startsWith("file://")) {
      try {
        const FileSystem = await import("expo-file-system/legacy");
        const base64 = await FileSystem.readAsStringAsync(uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        if (base64) return `data:image/png;base64,${base64}`;
      } catch {
        // try next
      }
    }
  }

  // 2. Try downloading remote URI to cache
  for (const uri of candidateUris) {
    if (uri.startsWith("http://") || uri.startsWith("https://")) {
      try {
        const FileSystem = await import("expo-file-system/legacy");
        if (FileSystem.cacheDirectory) {
          const cachedUri = FileSystem.cacheDirectory + "sbg_report_logo.png";
          const info = await FileSystem.getInfoAsync(cachedUri);
          if (info.exists) await FileSystem.deleteAsync(cachedUri);
          await FileSystem.downloadAsync(uri, cachedUri);
          const base64 = await FileSystem.readAsStringAsync(cachedUri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          if (base64) return `data:image/png;base64,${base64}`;
        }
      } catch {
        // try next
      }
    }
  }

  // 3. Fallback: fetch blob via FileReader (safe on Hermes, no stack overflow)
  for (const uri of candidateUris) {
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      const dataUri = await blobToDataUri(blob);
      if (dataUri) return dataUri;
      const buffer = await response.arrayBuffer();
      const base64 = uint8ArrayToBase64(new Uint8Array(buffer));
      if (base64) return `data:image/png;base64,${base64}`;
    } catch {
      // try next
    }
  }

  return null;
};

const formatMoney = (amount: number, currencyPrefix: string): string => {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.abs(safe).toLocaleString(undefined, {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return safe < 0
    ? `-${currencyPrefix}${formatted}`
    : `${currencyPrefix}${formatted}`;
};

const formatTxDate = (isoDate: string): string => {
  const d = new Date(isoDate);
  if (isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

export const buildMonthlyReportHtml = async (
  params: MonthlyReportParams,
): Promise<string> => {
  const summary = buildMonthlyReportSummary(params);
  const { studentName, currencyPrefix } = params;
  const logoUri = await getAppLogoDataUri();

  const generatedDate = new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const displayName = studentName.trim() || "Student";
  const isOverBudget = summary.remainingBalance < 0;
  const remainingColor = isOverBudget ? "#FF5B65" : "#20D997";
  const progressBarWidth = Math.min(
    100,
    Math.round(summary.utilizationPercent),
  );
  const progressBarColor =
    summary.utilizationPercent > 100
      ? "#FF5B65"
      : summary.utilizationPercent >= 80
        ? "#FF9F43"
        : "#168CFF";

  const logoHtml = logoUri
    ? `<img src="${logoUri}" alt="Student Budget Guardian" class="logo-img" />`
    : `<div class="logo-fallback">SBG</div>`;

  const categoryRowsHtml =
    summary.categoryRows.length > 0
      ? summary.categoryRows
          .map(
            (cat) => `
        <tr>
          <td>
            <div class="cat-cell">
              <span class="cat-dot" style="background-color: ${escapeHtml(cat.color)};"></span>
              <span class="cat-name">${escapeHtml(cat.name)}</span>
            </div>
          </td>
          <td class="num">${cat.allocated > 0 ? escapeHtml(formatMoney(cat.allocated, currencyPrefix)) : "—"}</td>
          <td class="num strong">${escapeHtml(formatMoney(cat.spent, currencyPrefix))}</td>
          <td class="num"><span class="pct-pill">${cat.percentageOfSpent}%</span></td>
        </tr>`,
          )
          .join("")
      : `<tr><td colspan="4" class="empty-cell">No category spending recorded for ${escapeHtml(summary.monthLabel)}.</td></tr>`;

  const transactionRowsHtml =
    summary.transactions.length > 0
      ? summary.transactions
          .map((tx) => {
            const cat = getCategoryById(tx.categoryId);
            const isIncome = tx.type === "income";
            const amountText = `${isIncome ? "+" : "-"}${formatMoney(tx.amount, currencyPrefix)}`;
            const amountClass = isIncome ? "amt-income" : "amt-expense";
            return `
        <tr>
          <td class="date-cell">${escapeHtml(formatTxDate(tx.date))}</td>
          <td>
            <div class="tx-title">${escapeHtml(tx.title)}</div>
            ${tx.note && tx.note !== tx.title ? `<div class="tx-note">${escapeHtml(tx.note)}</div>` : ""}
          </td>
          <td>
            <span class="cat-badge" style="border-color: ${escapeHtml(cat.color)}40; color: ${escapeHtml(cat.color)}; background-color: ${escapeHtml(cat.color)}15;">
              ${escapeHtml(cat.name)}
            </span>
          </td>
          <td class="num ${amountClass}">${escapeHtml(amountText)}</td>
        </tr>`;
          })
          .join("")
      : `<tr><td colspan="4" class="empty-cell">No transactions recorded for ${escapeHtml(summary.monthLabel)}.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Student Budget Guardian - ${escapeHtml(summary.monthLabel)}</title>
  <style>
    @page { size: A4; margin: 16mm 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background-color: #050D1C; color: #FFFFFF; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-size: 12px; line-height: 1.5; }
    .page-wrapper { background-color: #050D1C; padding: 4px; }
    .header-card { background: linear-gradient(135deg, #0A2552 0%, #071329 100%); border: 1px solid #263754; border-radius: 16px; padding: 20px 22px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
    .brand-row { display: flex; align-items: center; gap: 14px; }
    .logo-img { width: 48px; height: 48px; object-fit: contain; border-radius: 10px; }
    .logo-fallback { width: 48px; height: 48px; border-radius: 12px; background-color: #087BFF; color: #FFFFFF; font-weight: 800; font-size: 16px; display: flex; align-items: center; justify-content: center; }
    .brand-title { font-size: 20px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.3px; }
    .brand-title span { color: #168CFF; }
    .brand-subtitle { font-size: 11px; color: #8FA0C0; margin-top: 2px; }
    .meta-right { text-align: right; }
    .month-pill { display: inline-block; background-color: rgba(8,123,255,0.18); border: 1px solid rgba(22,140,255,0.45); color: #168CFF; font-weight: 700; font-size: 12px; padding: 4px 12px; border-radius: 999px; margin-bottom: 6px; }
    .meta-text { font-size: 10px; color: #8FA0C0; }
    .summary-grid { display: flex; gap: 12px; margin-bottom: 18px; page-break-inside: avoid; break-inside: avoid; }
    .kpi-card { flex: 1; background-color: #0B172E; border: 1px solid #263754; border-radius: 14px; padding: 14px 16px; }
    .kpi-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #8FA0C0; margin-bottom: 6px; }
    .kpi-value { font-size: 18px; font-weight: 800; color: #FFFFFF; }
    .kpi-sub { font-size: 10px; color: #8FA0C0; margin-top: 4px; }
    .progress-track { height: 6px; background-color: #111D35; border-radius: 999px; overflow: hidden; margin-top: 8px; }
    .progress-fill { height: 100%; border-radius: 999px; }
    .section-card { background-color: #0B172E; border: 1px solid #263754; border-radius: 16px; padding: 16px 18px; margin-bottom: 18px; }
    .section-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #192743; }
    .section-title { font-size: 14px; font-weight: 700; color: #FFFFFF; }
    .section-count { font-size: 11px; color: #8FA0C0; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; color: #8FA0C0; padding: 8px 6px; border-bottom: 1px solid #192743; }
    th.num, td.num { text-align: right; }
    td { padding: 9px 6px; border-bottom: 1px solid #111D35; vertical-align: middle; color: #E2E8F0; font-size: 11px; }
    tr:last-child td { border-bottom: none; }
    .cat-cell { display: flex; align-items: center; gap: 8px; }
    .cat-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
    .cat-name { font-weight: 600; color: #FFFFFF; }
    .strong { font-weight: 700; color: #FFFFFF; }
    .pct-pill { display: inline-block; background-color: #111D35; border: 1px solid #263754; color: #8FA0C0; padding: 2px 8px; border-radius: 999px; font-size: 10px; font-weight: 600; }
    .date-cell { color: #8FA0C0; white-space: nowrap; width: 95px; }
    .tx-title { font-weight: 600; color: #FFFFFF; }
    .tx-note { font-size: 10px; color: #8FA0C0; margin-top: 2px; }
    .cat-badge { display: inline-block; padding: 2px 8px; border-radius: 999px; border: 1px solid; font-size: 10px; font-weight: 600; white-space: nowrap; }
    .amt-expense { font-weight: 700; color: #FF5B65; white-space: nowrap; }
    .amt-income { font-weight: 700; color: #20D997; white-space: nowrap; }
    .empty-cell { text-align: center; color: #8FA0C0; padding: 18px 8px; font-style: italic; }
    .footer { text-align: center; color: #5C7194; font-size: 10px; margin-top: 10px; padding-top: 8px; border-top: 1px solid #111D35; }
  </style>
</head>
<body>
  <div class="page-wrapper">
    <div class="header-card">
      <div class="brand-row">
        ${logoHtml}
        <div>
          <div class="brand-title">Student <span>Budget Guardian</span></div>
          <div class="brand-subtitle">Monthly Financial Report • ${escapeHtml(displayName)}</div>
        </div>
      </div>
      <div class="meta-right">
        <div class="month-pill">${escapeHtml(summary.monthLabel)}</div>
        <div class="meta-text">Generated: ${escapeHtml(generatedDate)}</div>
      </div>
    </div>

    <div class="summary-grid">
      <div class="kpi-card">
        <div class="kpi-label">Monthly Budget</div>
        <div class="kpi-value" style="color: #168CFF;">${escapeHtml(formatMoney(summary.totalBudget, currencyPrefix))}</div>
        <div class="kpi-sub">Spending limit</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Expenses</div>
        <div class="kpi-value" style="color: #FF5B65;">${escapeHtml(formatMoney(summary.totalExpenses, currencyPrefix))}</div>
        <div class="kpi-sub">${summary.transactionCount} transaction${summary.transactionCount === 1 ? "" : "s"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Remaining Balance</div>
        <div class="kpi-value" style="color: ${remainingColor};">${escapeHtml(formatMoney(summary.remainingBalance, currencyPrefix))}</div>
        <div class="kpi-sub">${isOverBudget ? "Over budget" : "Available"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Budget Used</div>
        <div class="kpi-value">${summary.utilizationPercent}%</div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${progressBarWidth}%; background-color: ${progressBarColor};"></div>
        </div>
      </div>
    </div>

    <div class="section-card">
      <div class="section-header">
        <div class="section-title">Category-Wise Spending Breakdown</div>
        <div class="section-count">${summary.categoryRows.length} active categor${summary.categoryRows.length === 1 ? "y" : "ies"}</div>
      </div>
      <table>
        <thead><tr><th>Category</th><th class="num">Budget</th><th class="num">Spent</th><th class="num">Share</th></tr></thead>
        <tbody>${categoryRowsHtml}</tbody>
      </table>
    </div>

    <div class="section-card">
      <div class="section-header">
        <div class="section-title">Transaction History</div>
        <div class="section-count">${summary.transactions.length} record${summary.transactions.length === 1 ? "" : "s"}</div>
      </div>
      <table>
        <thead><tr><th>Date</th><th>Description</th><th>Category</th><th class="num">Amount</th></tr></thead>
        <tbody>${transactionRowsHtml}</tbody>
      </table>
    </div>

    <div class="footer">Student Budget Guardian • Plan. Track. Stay on Budget.</div>
  </div>
</body>
</html>`;
};

export const previewMonthlyReportPdf = async (
  params: MonthlyReportParams,
): Promise<void> => {
  const Print = await import("expo-print");
  const html = await buildMonthlyReportHtml(params);
  await Print.printAsync({ html });
};

export const exportAndShareMonthlyReportPdf = async (
  params: MonthlyReportParams,
): Promise<string> => {
  const Print = await import("expo-print");
  const Sharing = await import("expo-sharing");
  const html = await buildMonthlyReportHtml(params);
  const { uri, base64 } = await Print.printToFileAsync({ html, base64: true });

  const shortMonth =
    SHORT_MONTH_NAMES[Math.max(0, Math.min(11, params.month - 1))] || "Month";
  const fileName = `Student-Budget-Report-${shortMonth}-${params.year}.pdf`;

  let shareUri = uri;

  // Write to document directory using FileSystem legacy API
  if (base64) {
    try {
      const FileSystem = await import("expo-file-system/legacy");
      if (FileSystem.documentDirectory) {
        const targetUri = FileSystem.documentDirectory + fileName;
        const info = await FileSystem.getInfoAsync(targetUri);
        if (info.exists) await FileSystem.deleteAsync(targetUri);
        await FileSystem.writeAsStringAsync(targetUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });
        shareUri = targetUri;
      }
    } catch {
      // Fall back to original Print URI
    }
  }

  const normalizedUri = shareUri.startsWith("file://")
    ? shareUri
    : `file://${shareUri}`;

  const isSharingAvailable = await Sharing.isAvailableAsync();
  if (!isSharingAvailable) {
    await Print.printAsync({ html });
    return normalizedUri;
  }

  try {
    await Sharing.shareAsync(normalizedUri, {
      UTI: ".pdf",
      mimeType: "application/pdf",
      dialogTitle: `Share ${formatReportMonthLabel(params.month, params.year)} Report`,
    });
  } catch {
    await Print.printAsync({ html });
  }

  return normalizedUri;
};
