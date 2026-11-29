import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Calendar, Eye, FileText, Share2, X } from 'lucide-react-native';
import {
  useBudgetStore,
  useExpenseStore,
  useIncomeStore,
  useSettingsStore,
} from '@/store';
import { colors } from '@/theme/colors';
import {
  buildMonthlyReportSummary,
  exportAndShareMonthlyReportPdf,
  getAvailableReportMonths,
  previewMonthlyReportPdf,
} from '@/utils';

interface ExportReportModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function ExportReportModal({
  visible,
  onClose,
}: ExportReportModalProps) {
  const { expenses } = useExpenseStore();
  const { incomes } = useIncomeStore();
  const { monthlyBudget } = useBudgetStore();
  const { profile } = useSettingsStore();

  const currencyPrefix = profile.currencyPrefix || '$';

  const monthOptions = useMemo(
    () => getAvailableReportMonths([...expenses, ...incomes]),
    [expenses, incomes]
  );

  const [selectedKey, setSelectedKey] = useState<string>(
    monthOptions[0]?.key || ''
  );
  const [isExporting, setIsExporting] = useState<'preview' | 'share' | null>(
    null
  );

  const activeOption =
    monthOptions.find((m) => m.key === selectedKey) || monthOptions[0];

  const summary = useMemo(() => {
    if (!activeOption) return null;
    return buildMonthlyReportSummary({
      month: activeOption.month,
      year: activeOption.year,
      expenses,
      incomes,
      monthlyBudget,
    });
  }, [activeOption, expenses, incomes, monthlyBudget]);

  const handlePreview = async () => {
    if (!activeOption || isExporting) return;
    setIsExporting('preview');
    try {
      await previewMonthlyReportPdf({
        month: activeOption.month,
        year: activeOption.year,
        expenses,
        incomes,
        monthlyBudget,
        studentName: profile.name,
        currencyPrefix,
      });
    } catch (error) {
      Alert.alert(
        'Preview Failed',
        error instanceof Error
          ? error.message
          : 'Unable to preview PDF report on this device.'
      );
    } finally {
      setIsExporting(null);
    }
  };

  const handleShare = async () => {
    if (!activeOption || isExporting) return;
    setIsExporting('share');
    try {
      await exportAndShareMonthlyReportPdf({
        month: activeOption.month,
        year: activeOption.year,
        expenses,
        incomes,
        monthlyBudget,
        studentName: profile.name,
        currencyPrefix,
      });
    } catch (error) {
      Alert.alert(
        'Export Failed',
        error instanceof Error
          ? error.message
          : 'Unable to export or share the PDF report.'
      );
    } finally {
      setIsExporting(null);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View className="flex-1 justify-end bg-black/70">
        <View className="bg-[#0B172E] border-t border-[#263754] rounded-t-3xl px-5 pt-5 pb-8 max-h-[85%]">
          {/* Header */}
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center">
              <View
                className="w-9 h-9 rounded-full items-center justify-center mr-3"
                style={{ backgroundColor: colors.badge.infoBg }}
              >
                <FileText size={18} color={colors.brightBlue} />
              </View>
              <Text
                className="text-white text-lg font-bold"
                style={{ fontFamily: 'Inter_700Bold' }}
              >
                Export Monthly Report
              </Text>
            </View>

            <Pressable
              onPress={onClose}
              disabled={isExporting !== null}
              className="w-9 h-9 rounded-full bg-[#111D35] items-center justify-center active:opacity-70"
              accessibilityRole="button"
              accessibilityLabel="Close export report modal"
            >
              <X size={18} color={colors.text.secondary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Month Picker */}
            <Text className="text-text-secondary text-xs font-semibold uppercase tracking-wider mb-2.5 px-1">
              Select Report Month
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="mb-4"
              contentContainerStyle={{ paddingRight: 8 }}
            >
              {monthOptions.map((option) => {
                const isSelected = option.key === activeOption?.key;
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setSelectedKey(option.key)}
                    className={`flex-row items-center px-3.5 py-2.5 rounded-xl border mr-2.5 ${
                      isSelected
                        ? 'bg-[#087BFF]/20 border-[#168CFF]'
                        : 'bg-[#111D35] border-[#263754]'
                    }`}
                  >
                    <Calendar
                      size={14}
                      color={
                        isSelected ? colors.brightBlue : colors.text.secondary
                      }
                    />
                    <Text
                      className={`text-xs font-semibold ml-1.5 ${
                        isSelected ? 'text-white' : 'text-text-secondary'
                      }`}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Selected Month Summary Preview */}
            {summary && (
              <View className="bg-[#111D35] border border-[#263754] rounded-2xl p-4 mb-5">
                <View className="flex-row items-center justify-between mb-3 pb-2.5 border-b border-[#192743]">
                  <Text
                    className="text-white text-sm font-bold"
                    style={{ fontFamily: 'Inter_700Bold' }}
                  >
                    {summary.monthLabel} Summary
                  </Text>
                  <Text className="text-text-secondary text-xs">
                    {summary.transactionCount} transaction
                    {summary.transactionCount === 1 ? '' : 's'}
                  </Text>
                </View>

                <View className="flex-row justify-between mb-2">
                  <Text className="text-text-secondary text-xs">
                    Monthly Budget
                  </Text>
                  <Text className="text-white text-xs font-semibold">
                    {currencyPrefix}
                    {summary.totalBudget.toLocaleString()}
                  </Text>
                </View>

                <View className="flex-row justify-between mb-2">
                  <Text className="text-text-secondary text-xs">
                    Total Expenses
                  </Text>
                  <Text className="text-[#FF5B65] text-xs font-semibold">
                    {currencyPrefix}
                    {summary.totalExpenses.toLocaleString()}
                  </Text>
                </View>

                <View className="flex-row justify-between">
                  <Text className="text-text-secondary text-xs">
                    Remaining Balance
                  </Text>
                  <Text
                    className={`text-xs font-semibold ${
                      summary.remainingBalance < 0
                        ? 'text-[#FF5B65]'
                        : 'text-[#20D997]'
                    }`}
                  >
                    {summary.remainingBalance < 0 ? '-' : ''}
                    {currencyPrefix}
                    {Math.abs(summary.remainingBalance).toLocaleString()}
                  </Text>
                </View>
              </View>
            )}
          </ScrollView>

          {/* Action Buttons */}
          <View className="flex-row gap-3 mt-1">
            <Pressable
              onPress={handlePreview}
              disabled={isExporting !== null}
              className="flex-1 py-3.5 rounded-full flex-row items-center justify-center border border-[#263754] bg-[#111D35] active:opacity-80"
              accessibilityRole="button"
              accessibilityLabel="Preview PDF report"
            >
              {isExporting === 'preview' ? (
                <ActivityIndicator size="small" color={colors.brightBlue} />
              ) : (
                <>
                  <Eye size={17} color={colors.brightBlue} />
                  <Text
                    className="text-white text-sm font-semibold ml-2"
                    style={{ fontFamily: 'Inter_600SemiBold' }}
                  >
                    Preview
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              onPress={handleShare}
              disabled={isExporting !== null}
              className="flex-[1.3] bg-[#087BFF] py-3.5 rounded-full flex-row items-center justify-center active:opacity-90"
              accessibilityRole="button"
              accessibilityLabel="Download or share PDF report"
            >
              {isExporting === 'share' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Share2 size={17} color="#FFFFFF" />
                  <Text
                    className="text-white text-sm font-bold ml-2"
                    style={{ fontFamily: 'Inter_700Bold' }}
                  >
                    Share / Save PDF
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
