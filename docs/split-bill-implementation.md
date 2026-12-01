# Split Bill Screen — Developer Implementation Guide

This guide provides complete, copy-paste-ready code and step-by-step instructions to implement the **Split Bill** feature in **Student Budget Guardian**. It follows `AGENTS.md` conventions (TypeScript, NativeWind, Zustand, AsyncStorage persistence via `safeAsyncStorage`, and `lucide-react-native` icons) without adding any new packages.

---

## Overview & Folder Structure

Create and update the following files in the exact order listed below:

```text
src/
├── types/
│   └── split-bill.ts                      # Step 1: Create
├── utils/
│   ├── split-bill.ts                      # Step 2: Create
│   └── index.ts                           # Step 2b: Update (add export)
├── store/
│   ├── split-bill-store.ts                # Step 3: Create
│   └── index.ts                           # Step 3b: Update (add export)
├── components/
│   └── split-bill/
│       ├── SplitParticipantRow.tsx        # Step 4: Create
│       ├── SplitBillCard.tsx              # Step 5: Create
│       ├── SplitBillScreen.tsx            # Step 6: Create
│       └── index.ts                       # Step 7: Create
└── app/
    └── index.tsx                          # Step 8: Update (wire navigation)
```

---

## Step 1: Create Split Bill TypeScript Types

> **Create this file:** `src/types/split-bill.ts` (inside the `src/types/` folder) and paste the code below.

```ts
export type SplitMode = 'equal' | 'custom';

export interface SplitParticipant {
  id: string;
  name: string;
  amount: number;
  isPaid: boolean;
  isCurrentUser: boolean;
}

export interface SplitBill {
  id: string;
  title: string;
  totalAmount: number;
  categoryId: string;
  date: string;
  splitMode: SplitMode;
  participants: SplitParticipant[];
  note?: string;
  createdAt: string;
  isSettled: boolean;
}
```

---

## Step 2: Create Split Bill Calculation Utilities

> **Create this file:** `src/utils/split-bill.ts` (inside the `src/utils/` folder) and paste the code below.

These pure functions handle equal division without floating-point rounding drift (any remainder cents are assigned to the first participant so the sum always equals `totalAmount`), custom split validation, and unpaid balance tracking.

```ts
import { SplitParticipant } from '@/types/split-bill';

/**
 * Splits a total amount equally among `participantCount` people using integer
 * minor units (cents/paisa) so the shares always sum back to `totalAmount`.
 */
export const calculateEqualSplit = (
  totalAmount: number,
  participantCount: number
): number[] => {
  if (participantCount <= 0 || totalAmount <= 0 || !Number.isFinite(totalAmount)) {
    return Array(Math.max(0, participantCount)).fill(0);
  }

  const totalMinor = Math.round(totalAmount * 100);
  const baseMinor = Math.floor(totalMinor / participantCount);
  const remainder = totalMinor - baseMinor * participantCount;

  return Array.from({ length: participantCount }, (_, index) => {
    const shareMinor = index === 0 ? baseMinor + remainder : baseMinor;
    return shareMinor / 100;
  });
};

/**
 * Calculates how much is still owed by unpaid participants.
 */
export const calculateRemainingUnpaid = (
  participants: SplitParticipant[]
): number => {
  const unpaidMinor = participants
    .filter((p) => !p.isPaid)
    .reduce((sum, p) => sum + Math.round((p.amount || 0) * 100), 0);
  return unpaidMinor / 100;
};

/**
 * Validates that custom participant amounts sum up to the bill total (within 0.01 tolerance).
 */
export const validateCustomSplits = (
  totalAmount: number,
  participants: SplitParticipant[]
): { isValid: boolean; difference: number } => {
  const totalMinor = Math.round((totalAmount || 0) * 100);
  const assignedMinor = participants.reduce(
    (sum, p) => sum + Math.round((p.amount || 0) * 100),
    0
  );
  const diffMinor = totalMinor - assignedMinor;
  return {
    isValid: Math.abs(diffMinor) <= 1 && totalMinor > 0,
    difference: diffMinor / 100,
  };
};
```

### Step 2b: Export from `src/utils/index.ts`

> **Update this file:** `src/utils/index.ts` — add the following export line at the bottom.

```ts
export * from './split-bill';
```

---

## Step 3: Create Split Bill Zustand Store

> **Create this file:** `src/store/split-bill-store.ts` (inside the `src/store/` folder) and paste the code below.

```ts
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { safeAsyncStorage } from './storage';
import { SplitBill } from '@/types/split-bill';

export interface SplitBillState {
  bills: SplitBill[];

  addSplitBill: (
    bill: Omit<SplitBill, 'id' | 'createdAt' | 'isSettled'>
  ) => void;
  toggleParticipantPaid: (billId: string, participantId: string) => void;
  deleteSplitBill: (billId: string) => void;
  resetSplitBills: () => void;
}

export const useSplitBillStore = create<SplitBillState>()(
  persist(
    (set) => ({
      bills: [],

      addSplitBill: (bill) =>
        set((state) => {
          const allPaid = bill.participants.every((p) => p.isPaid);
          const newBill: SplitBill = {
            ...bill,
            id: `split-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            createdAt: new Date().toISOString(),
            isSettled: allPaid,
          };
          return {
            bills: [newBill, ...state.bills],
          };
        }),

      toggleParticipantPaid: (billId, participantId) =>
        set((state) => ({
          bills: state.bills.map((bill) => {
            if (bill.id !== billId) return bill;
            const updatedParticipants = bill.participants.map((p) =>
              p.id === participantId ? { ...p, isPaid: !p.isPaid } : p
            );
            return {
              ...bill,
              participants: updatedParticipants,
              isSettled: updatedParticipants.every((p) => p.isPaid),
            };
          }),
        })),

      deleteSplitBill: (billId) =>
        set((state) => ({
          bills: state.bills.filter((b) => b.id !== billId),
        })),

      resetSplitBills: () => set({ bills: [] }),
    }),
    {
      name: 'student-split-bill-v1',
      storage: createJSONStorage(() => safeAsyncStorage),
    }
  )
);
```

### Step 3b: Export from `src/store/index.ts`

> **Update this file:** `src/store/index.ts` — add the following export line alongside the existing store exports.

```ts
export * from './split-bill-store';
```

---

## Step 4: Create `SplitParticipantRow` Component

> **Create this file:** `src/components/split-bill/SplitParticipantRow.tsx` (create the `src/components/split-bill/` folder first, then create this file inside it) and paste the code below.

```tsx
import React from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { CheckCircle2, Circle, Trash2 } from 'lucide-react-native';
import { SplitMode, SplitParticipant } from '@/types/split-bill';
import { colors } from '@/theme/colors';

interface SplitParticipantRowProps {
  participant: SplitParticipant;
  splitMode: SplitMode;
  currencyPrefix: string;
  canRemove: boolean;
  onAmountChange: (id: string, value: string) => void;
  onTogglePaid: (id: string) => void;
  onRemove: (id: string) => void;
}

export default function SplitParticipantRow({
  participant,
  splitMode,
  currencyPrefix,
  canRemove,
  onAmountChange,
  onTogglePaid,
  onRemove,
}: SplitParticipantRowProps) {
  const initial = participant.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <View className="flex-row items-center justify-between bg-[#111D35] border border-[#263754] rounded-2xl px-3.5 py-3 mb-2.5">
      {/* Left: Avatar + Name + Paid Toggle */}
      <View className="flex-row items-center flex-1 mr-2">
        <View
          className="w-9 h-9 rounded-full items-center justify-center mr-3"
          style={{
            backgroundColor: participant.isCurrentUser
              ? colors.primary
              : '#192743',
          }}
        >
          <Text className="text-white text-sm font-bold">{initial}</Text>
        </View>

        <View className="flex-1">
          <Text
            className="text-white text-sm font-semibold"
            numberOfLines={1}
          >
            {participant.name}
            {participant.isCurrentUser ? ' (You)' : ''}
          </Text>

          <Pressable
            onPress={() => onTogglePaid(participant.id)}
            hitSlop={8}
            className="flex-row items-center mt-0.5 self-start"
          >
            {participant.isPaid ? (
              <CheckCircle2 size={13} color={colors.success} />
            ) : (
              <Circle size={13} color={colors.text.secondary} />
            )}
            <Text
              className={`text-[11px] font-medium ml-1 ${
                participant.isPaid ? 'text-success' : 'text-text-secondary'
              }`}
            >
              {participant.isPaid ? 'Paid' : 'Unpaid'}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Right: Share Amount + Remove */}
      <View className="flex-row items-center">
        {splitMode === 'equal' ? (
          <View className="bg-[#071329] border border-[#263754] rounded-xl px-3 py-1.5 min-w-[82px] items-end">
            <Text className="text-white text-sm font-bold">
              {currencyPrefix}
              {participant.amount.toFixed(2)}
            </Text>
          </View>
        ) : (
          <View className="flex-row items-center bg-[#071329] border border-[#168CFF]/60 rounded-xl px-2.5 py-1.5 min-w-[88px]">
            <Text className="text-text-secondary text-xs font-semibold mr-1">
              {currencyPrefix}
            </Text>
            <TextInput
              value={participant.amount > 0 ? String(participant.amount) : ''}
              onChangeText={(text) => onAmountChange(participant.id, text)}
              placeholder="0.00"
              placeholderTextColor={colors.text.tertiary}
              keyboardType="decimal-pad"
              className="text-white text-sm font-bold flex-1 p-0 text-right"
            />
          </View>
        )}

        {canRemove && !participant.isCurrentUser ? (
          <Pressable
            onPress={() => onRemove(participant.id)}
            hitSlop={8}
            className="ml-2.5 p-1.5 rounded-lg active:opacity-70"
            accessibilityRole="button"
            accessibilityLabel={`Remove ${participant.name}`}
          >
            <Trash2 size={16} color={colors.danger} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
```

---

## Step 5: Create `SplitBillCard` Component

> **Create this file:** `src/components/split-bill/SplitBillCard.tsx` (inside `src/components/split-bill/`) and paste the code below.

```tsx
import React from 'react';
import { View, Text, Pressable, Alert } from 'react-native';
import { CheckCircle2, Clock, Trash2 } from 'lucide-react-native';
import { SplitBill } from '@/types/split-bill';
import { getCategoryById } from '@/data/categories';
import { calculateRemainingUnpaid } from '@/utils';
import { colors } from '@/theme/colors';

interface SplitBillCardProps {
  bill: SplitBill;
  currencyPrefix: string;
  onTogglePaid: (billId: string, participantId: string) => void;
  onDelete: (billId: string) => void;
}

export default function SplitBillCard({
  bill,
  currencyPrefix,
  onTogglePaid,
  onDelete,
}: SplitBillCardProps) {
  const category = getCategoryById(bill.categoryId);
  const unpaidTotal = calculateRemainingUnpaid(bill.participants);
  const paidCount = bill.participants.filter((p) => p.isPaid).length;

  const confirmDelete = () => {
    Alert.alert(
      'Delete Split Bill',
      `Remove "${bill.title}" from your split bill records?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => onDelete(bill.id),
        },
      ]
    );
  };

  return (
    <View className="bg-[#0B172E] border border-[#263754] rounded-2xl p-4 mb-3">
      {/* Header Row */}
      <View className="flex-row items-start justify-between mb-3">
        <View className="flex-1 pr-3">
          <View className="flex-row items-center">
            <Text className="text-white text-base font-bold" numberOfLines={1}>
              {bill.title}
            </Text>
            <View
              className="ml-2 px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: bill.isSettled
                  ? colors.badge.successBg
                  : colors.badge.warningBg,
              }}
            >
              <Text
                className="text-[10px] font-semibold"
                style={{
                  color: bill.isSettled ? colors.success : colors.warning,
                }}
              >
                {bill.isSettled ? 'Settled' : 'Pending'}
              </Text>
            </View>
          </View>

          <Text className="text-text-secondary text-xs mt-1">
            {category.name} • {new Date(bill.date).toLocaleDateString()}
          </Text>
        </View>

        <View className="items-end">
          <Text className="text-white text-base font-bold">
            {currencyPrefix}
            {bill.totalAmount.toFixed(2)}
          </Text>
          <Text className="text-text-secondary text-[11px] mt-0.5">
            {paidCount}/{bill.participants.length} paid
          </Text>
        </View>
      </View>

      {/* Participant Status Chips (Tap to toggle Paid/Unpaid) */}
      <View className="flex-row flex-wrap gap-2 mb-3">
        {bill.participants.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => onTogglePaid(bill.id, p.id)}
            className={`flex-row items-center px-2.5 py-1.5 rounded-xl border active:opacity-75 ${
              p.isPaid
                ? 'bg-[#20D997]/10 border-[#20D997]/40'
                : 'bg-[#111D35] border-[#263754]'
            }`}
          >
            {p.isPaid ? (
              <CheckCircle2 size={13} color={colors.success} />
            ) : (
              <Clock size={13} color={colors.warning} />
            )}
            <Text className="text-white text-xs font-medium ml-1.5">
              {p.name}: {currencyPrefix}
              {p.amount.toFixed(2)}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Footer Row */}
      <View className="flex-row items-center justify-between pt-2.5 border-t border-[#192743]">
        <Text className="text-text-secondary text-xs">
          {unpaidTotal > 0
            ? `Remaining unpaid: ${currencyPrefix}${unpaidTotal.toFixed(2)}`
            : 'All shares settled'}
        </Text>

        <Pressable
          onPress={confirmDelete}
          hitSlop={8}
          className="flex-row items-center px-2 py-1 rounded-lg active:opacity-70"
        >
          <Trash2 size={14} color={colors.danger} />
          <Text className="text-danger text-xs font-semibold ml-1">Delete</Text>
        </Pressable>
      </View>
    </View>
  );
}
```

---

## Step 6: Create `SplitBillScreen` Component

> **Create this file:** `src/components/split-bill/SplitBillScreen.tsx` (inside `src/components/split-bill/`) and paste the code below.

```tsx
import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronDown,
  ChevronLeft,
  DollarSign,
  Plus,
  Receipt,
  Users,
} from 'lucide-react-native';
import CategoryPickerModal from '@/components/expenses/CategoryPickerModal';
import { EXPENSE_CATEGORIES } from '@/data/categories';
import {
  useExpenseStore,
  useSettingsStore,
  useSplitBillStore,
} from '@/store';
import { colors } from '@/theme/colors';
import { Category } from '@/types/budget';
import { SplitMode, SplitParticipant } from '@/types/split-bill';
import { calculateEqualSplit, validateCustomSplits } from '@/utils';
import SplitBillCard from './SplitBillCard';
import SplitParticipantRow from './SplitParticipantRow';

interface SplitBillScreenProps {
  onBack: () => void;
}

export default function SplitBillScreen({ onBack }: SplitBillScreenProps) {
  const insets = useSafeAreaInsets();
  const { profile } = useSettingsStore();
  const { addExpense } = useExpenseStore();
  const { bills, addSplitBill, toggleParticipantPaid, deleteSplitBill } =
    useSplitBillStore();

  const currencyPrefix = profile.currencyPrefix || '$';
  const currentUserName = profile.name.trim() || 'You';

  // Form State
  const [title, setTitle] = useState('');
  const [totalAmountText, setTotalAmountText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category>(
    EXPENSE_CATEGORIES[0]
  );
  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [friendNameInput, setFriendNameInput] = useState('');
  const [recordMyShareAsExpense, setRecordMyShareAsExpense] = useState(true);
  const [isCategoryModalVisible, setIsCategoryModalVisible] = useState(false);

  const [participants, setParticipants] = useState<SplitParticipant[]>([
    {
      id: 'user-self',
      name: currentUserName,
      amount: 0,
      isPaid: true,
      isCurrentUser: true,
    },
  ]);

  const numericTotal = parseFloat(totalAmountText.replace(/[^0-9.]/g, '')) || 0;

  // Compute live shares based on equal or custom mode
  const computedParticipants = useMemo(() => {
    if (splitMode === 'custom') {
      return participants;
    }
    const shares = calculateEqualSplit(numericTotal, participants.length);
    return participants.map((p, index) => ({
      ...p,
      amount: shares[index] ?? 0,
    }));
  }, [splitMode, numericTotal, participants]);

  const customValidation = useMemo(
    () => validateCustomSplits(numericTotal, computedParticipants),
    [numericTotal, computedParticipants]
  );

  const handleAddFriend = () => {
    const trimmed = friendNameInput.trim();
    if (!trimmed) {
      Alert.alert('Name Required', 'Enter your friend’s name to add them.');
      return;
    }

    setParticipants((prev) => [
      ...prev,
      {
        id: `friend-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        amount: 0,
        isPaid: false,
        isCurrentUser: false,
      },
    ]);
    setFriendNameInput('');
  };

  const handleCustomAmountChange = (id: string, raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, '');
    const parsed = parseFloat(cleaned) || 0;
    setParticipants((prev) =>
      prev.map((p) => (p.id === id ? { ...p, amount: parsed } : p))
    );
  };

  const handleToggleParticipantPaid = (id: string) => {
    setParticipants((prev) =>
      prev.map((p) => (p.id === id ? { ...p, isPaid: !p.isPaid } : p))
    );
  };

  const handleRemoveParticipant = (id: string) => {
    setParticipants((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveSplitBill = () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      Alert.alert('Title Required', 'Please enter a bill title (e.g. Pizza Night).');
      return;
    }
    if (numericTotal <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a total bill amount greater than 0.');
      return;
    }
    if (computedParticipants.length < 2) {
      Alert.alert('Add Friends', 'Add at least one other person to split the bill.');
      return;
    }
    if (splitMode === 'custom' && !customValidation.isValid) {
      Alert.alert(
        'Amounts Do Not Match',
        `Custom shares must equal ${currencyPrefix}${numericTotal.toFixed(2)}. Remaining difference: ${currencyPrefix}${customValidation.difference.toFixed(2)}.`
      );
      return;
    }

    const nowIso = new Date().toISOString();

    addSplitBill({
      title: trimmedTitle,
      totalAmount: numericTotal,
      categoryId: selectedCategory.id,
      date: nowIso,
      splitMode,
      participants: computedParticipants,
    });

    if (recordMyShareAsExpense) {
      const myShare =
        computedParticipants.find((p) => p.isCurrentUser)?.amount || 0;
      if (myShare > 0) {
        addExpense({
          title: `${trimmedTitle} (Split Share)`,
          amount: myShare,
          categoryId: selectedCategory.id,
          date: nowIso,
          note: `Split with ${computedParticipants.length - 1} friend(s)`,
        });
      }
    }

    // Reset form for next split
    setTitle('');
    setTotalAmountText('');
    setParticipants([
      {
        id: 'user-self',
        name: currentUserName,
        amount: 0,
        isPaid: true,
        isCurrentUser: true,
      },
    ]);

    Alert.alert('Saved', 'Split bill saved successfully.');
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.darkNavy }}
      edges={['top']}
    >
      {/* Header */}
      <View className="px-5 pt-2 pb-3 flex-row items-center justify-between border-b border-[#111D35]">
        <Pressable
          onPress={onBack}
          className="w-10 h-10 items-center justify-center -ml-2 rounded-full active:bg-[#111D35]"
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={24} color="#FFFFFF" />
        </Pressable>

        <Text className="text-white text-lg font-bold">Split Bill</Text>

        <View className="w-10 h-10" />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          className="flex-1 px-5 pt-4"
          contentContainerStyle={{
            paddingBottom: Math.max(insets.bottom + 24, 32),
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Bill Title */}
          <View className="bg-[#0B172E] border border-[#263754] rounded-2xl p-4 flex-row items-center mb-3">
            <Receipt size={20} color={colors.brightBlue} />
            <View className="flex-1 ml-3">
              <Text className="text-text-secondary text-xs font-medium">
                Bill Title
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. Hostel Dinner, Group Cab"
                placeholderTextColor={colors.text.tertiary}
                className="text-white text-sm font-semibold p-0 mt-0.5"
              />
            </View>
          </View>

          {/* Total Amount */}
          <View className="bg-[#0B172E] border border-[#263754] rounded-2xl p-4 flex-row items-center mb-3">
            <DollarSign size={20} color={colors.brightBlue} />
            <View className="flex-1 ml-3">
              <Text className="text-text-secondary text-xs font-medium">
                Total Bill Amount ({currencyPrefix})
              </Text>
              <TextInput
                value={totalAmountText}
                onChangeText={(t) =>
                  setTotalAmountText(t.replace(/[^0-9.]/g, ''))
                }
                placeholder="0.00"
                placeholderTextColor={colors.text.tertiary}
                keyboardType="decimal-pad"
                className="text-white text-base font-bold p-0 mt-0.5"
              />
            </View>
          </View>

          {/* Category Selector */}
          <Pressable
            onPress={() => setIsCategoryModalVisible(true)}
            className="bg-[#0B172E] border border-[#263754] rounded-2xl p-4 flex-row items-center justify-between mb-4 active:bg-[#111D35]"
          >
            <View>
              <Text className="text-text-secondary text-xs font-medium">
                Category
              </Text>
              <Text className="text-white text-sm font-semibold mt-0.5">
                {selectedCategory.name}
              </Text>
            </View>
            <ChevronDown size={18} color={colors.text.secondary} />
          </Pressable>

          {/* Split Mode Segmented Toggle */}
          <View className="flex-row bg-[#0B172E] border border-[#263754] rounded-2xl p-1 mb-4">
            {(['equal', 'custom'] as SplitMode[]).map((mode) => {
              const active = splitMode === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => setSplitMode(mode)}
                  className={`flex-1 py-2.5 rounded-xl items-center ${
                    active ? 'bg-[#087BFF]' : 'bg-transparent'
                  }`}
                >
                  <Text
                    className={`text-xs font-bold capitalize ${
                      active ? 'text-white' : 'text-text-secondary'
                    }`}
                  >
                    {mode === 'equal' ? 'Split Equally' : 'Custom Amounts'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Participants Section */}
          <View className="bg-[#0B172E] border border-[#263754] rounded-2xl p-4 mb-4">
            <View className="flex-row items-center justify-between mb-3">
              <View className="flex-row items-center">
                <Users size={17} color={colors.brightBlue} />
                <Text className="text-white text-sm font-bold ml-2">
                  Participants ({computedParticipants.length})
                </Text>
              </View>

              {splitMode === 'custom' && numericTotal > 0 ? (
                <Text
                  className={`text-xs font-semibold ${
                    customValidation.isValid ? 'text-success' : 'text-warning'
                  }`}
                >
                  {customValidation.isValid
                    ? 'Balanced'
                    : `Diff: ${currencyPrefix}${customValidation.difference.toFixed(2)}`}
                </Text>
              ) : null}
            </View>

            {/* Add Friend Input */}
            <View className="flex-row items-center mb-3">
              <TextInput
                value={friendNameInput}
                onChangeText={setFriendNameInput}
                placeholder="Add friend name..."
                placeholderTextColor={colors.text.tertiary}
                returnKeyType="done"
                onSubmitEditing={handleAddFriend}
                className="flex-1 bg-[#111D35] border border-[#263754] rounded-xl px-3.5 py-2.5 text-white text-sm mr-2"
              />
              <Pressable
                onPress={handleAddFriend}
                className="bg-[#087BFF] px-3.5 py-2.5 rounded-xl flex-row items-center active:opacity-90"
              >
                <Plus size={16} color="#FFFFFF" />
                <Text className="text-white text-xs font-bold ml-1">Add</Text>
              </Pressable>
            </View>

            {/* Participant Rows */}
            {computedParticipants.map((participant) => (
              <SplitParticipantRow
                key={participant.id}
                participant={participant}
                splitMode={splitMode}
                currencyPrefix={currencyPrefix}
                canRemove={computedParticipants.length > 1}
                onAmountChange={handleCustomAmountChange}
                onTogglePaid={handleToggleParticipantPaid}
                onRemove={handleRemoveParticipant}
              />
            ))}
          </View>

          {/* Record My Share as Expense Toggle */}
          <View className="bg-[#0B172E] border border-[#263754] rounded-2xl px-4 py-3 flex-row items-center justify-between mb-5">
            <View className="flex-1 pr-3">
              <Text className="text-white text-sm font-semibold">
                Add My Share to Expenses
              </Text>
              <Text className="text-text-secondary text-xs mt-0.5">
                Deducts your share from your monthly budget automatically
              </Text>
            </View>
            <Switch
              value={recordMyShareAsExpense}
              onValueChange={setRecordMyShareAsExpense}
              trackColor={{ false: '#192743', true: colors.primary }}
              thumbColor="#FFFFFF"
            />
          </View>

          {/* Save Button */}
          <Pressable
            onPress={handleSaveSplitBill}
            className="w-full bg-[#087BFF] py-4 rounded-full items-center justify-center mb-6 active:opacity-90"
          >
            <Text className="text-white text-base font-bold">
              Save Split Bill
            </Text>
          </Pressable>

          {/* Saved Split Bills History */}
          <Text className="text-white text-base font-bold mb-3">
            Recent Split Bills ({bills.length})
          </Text>

          {bills.length === 0 ? (
            <View className="bg-[#0B172E] border border-[#263754] rounded-2xl p-5 items-center">
              <Text className="text-text-secondary text-sm text-center">
                No split bills yet. Add friends above to split your first bill.
              </Text>
            </View>
          ) : (
            bills.map((bill) => (
              <SplitBillCard
                key={bill.id}
                bill={bill}
                currencyPrefix={currencyPrefix}
                onTogglePaid={toggleParticipantPaid}
                onDelete={deleteSplitBill}
              />
            ))
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <CategoryPickerModal
        visible={isCategoryModalVisible}
        selectedCategoryId={selectedCategory.id}
        onSelectCategory={setSelectedCategory}
        onClose={() => setIsCategoryModalVisible(false)}
      />
    </SafeAreaView>
  );
}
```

---

## Step 7: Create Barrel Export

> **Create this file:** `src/components/split-bill/index.ts` (inside `src/components/split-bill/`) and paste the code below.

```ts
export { default as SplitBillScreen } from './SplitBillScreen';
export { default as SplitBillCard } from './SplitBillCard';
export { default as SplitParticipantRow } from './SplitParticipantRow';
```

---

## Step 8: Wire `SplitBillScreen` Into App Navigation

> **Update this file:** `src/app/index.tsx`

1. **Import `SplitBillScreen`** at the top of `src/app/index.tsx`:

```tsx
import { SplitBillScreen } from '@/components/split-bill';
```

2. **Add modal/screen state** inside `Index()`:

```tsx
const [showSplitBill, setShowSplitBill] = useState(false);
```

3. **Render `SplitBillScreen`** before the tab returns inside `Index()`:

```tsx
if (showSplitBill) {
  return <SplitBillScreen onBack={() => setShowSplitBill(false)} />;
}
```

4. **Pass `onOpenSplitBill` to `SettingsScreen`** at the bottom of `src/app/index.tsx`:

```tsx
  // 5. Settings Tab
  return (
    <SettingsScreen
      activeTab={activeTab}
      onTabPress={setActiveTab}
      onOpenSplitBill={() => setShowSplitBill(true)}
      onLoggedOut={() => {
        setIsReplayingOnboarding(false);
        setActiveTab('home');
      }}
    />
  );
```

---

## Step 9: Add `"Split Bill"` Entry Point in `SettingsScreen`

> **Update this file:** `src/components/settings/SettingsScreen.tsx`

1. **Import `Users`** from `lucide-react-native` at the top of `src/components/settings/SettingsScreen.tsx`:

```tsx
import {
  Bell,
  FileText,
  HelpCircle,
  Info,
  LogOut,
  Moon,
  Settings as SettingsIcon,
  Target,
  Users,
} from 'lucide-react-native';
```

2. **Add `onOpenSplitBill?: () => void;` to `SettingsScreenProps` and destructure it**:

```tsx
interface SettingsScreenProps {
  activeTab: TabKey;
  onTabPress: (tab: TabKey) => void;
  onOpenSplitBill?: () => void;
  onLoggedOut?: () => void;
}

export default function SettingsScreen({
  activeTab,
  onTabPress,
  onOpenSplitBill,
  onLoggedOut,
}: SettingsScreenProps) {
```

3. **Add the `"Split Bill"` `SettingsItem`** inside the preferences group card (right after `Export Monthly Report`):

```tsx
          <SettingsItem
            icon={<FileText size={19} color={colors.brightBlue} />}
            iconBgColor={colors.badge.infoBg}
            title="Export Monthly Report"
            subtitle="Download or share PDF summary"
            onPress={() => setIsExportReportVisible(true)}
          />

          <SettingsItem
            icon={<Users size={19} color={colors.success} />}
            iconBgColor={colors.badge.successBg}
            title="Split Bill"
            subtitle="Share expenses with friends"
            onPress={() => onOpenSplitBill?.()}
          />
```

---

## Verification Checklist for Developer

1. Run `npx tsc --noEmit` to confirm zero TypeScript errors.
2. Test adding a bill in **Equal** mode and verify shares sum to the exact total.
3. Test **Custom** mode validation when amounts do not match the total.
4. Confirm toggling **"Add My Share to Expenses"** records the user's share on the Home screen and updates the monthly budget.
5. Restart the app and verify saved split bills and paid/unpaid statuses persist via `AsyncStorage`.
