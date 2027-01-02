import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { Truck, CheckCircle, Clock } from 'lucide-react-native';
import { DetailHeader } from '@/components/stats/DetailHeader';
import { BreakdownTable } from '@/components/stats/BreakdownTable';
import { useAnalytics } from '@/hooks/useAnalytics';
import { TimeRange } from '@/lib/analytics-utils';
import { FigureText } from '@/components/stats/FigureText';
import { InsightsRangeTabs } from '@/components/stats/InsightsRangeTabs';
import { useInsightsBottomPad, useInsightsColors, useInsightsTopCardHeight } from '@/lib/insights-theme';

export default function LogisticsInsightScreen() {
  const bottomPad = useInsightsBottomPad();
  const topCardMinHeight = useInsightsTopCardHeight();
  const colors = useInsightsColors();
  const [timeRange, setTimeRange] = useState<TimeRange>('7d');
  const analytics = useAnalytics(timeRange, 'orders');

  const timeRangeOptions: { key: TimeRange; label: string }[] = [
    { key: '7d', label: 'Last 7 days' },
    { key: 'month', label: 'This Month' },
    { key: '30d', label: 'Last 30 days' },
    { key: 'year', label: 'This Year' },
    { key: 'lastYear', label: 'Last Year' },
    { key: 'all', label: 'All Time' },
  ];

  // Logistics breakdown rows
  const logisticsRows = analytics.logisticsBreakdown.map((item) => ({
    label: item.label,
    value: `${item.ordersShipped} shipped`,
    subValue: `${item.onTimeRate}% delivery rate`,
    percentage: item.onTimeRate,
    color:
      item.onTimeRate >= 90
        ? colors.success
        : item.onTimeRate >= 70
        ? colors.warning
        : colors.danger,
  }));

  // Calculate totals
  const totalShipped = analytics.logisticsBreakdown.reduce(
    (sum, item) => sum + item.ordersShipped,
    0
  );
  const avgDeliveryRate =
    analytics.logisticsBreakdown.length > 0
      ? (
          analytics.logisticsBreakdown.reduce((sum, item) => sum + item.onTimeRate, 0) /
          analytics.logisticsBreakdown.length
        ).toFixed(0)
      : '0';

  // Top carrier
  const topCarrier = analytics.logisticsBreakdown[0];

  return (
    <View className="flex-1" style={{ backgroundColor: colors.bg.screen }}>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView className="flex-1" edges={['top']}>
        <DetailHeader
          title="Logistics Analytics"
          subtitle="Shipping carrier performance"
        />

        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: bottomPad }}
        >
          {/* Time Range Selector */}
          <InsightsRangeTabs options={timeRangeOptions} value={timeRange} onChange={setTimeRange} />

          {/* Top Carrier Card */}
          {topCarrier && (
            <View
              className="rounded-[26px] p-5 mt-4"
              style={[colors.getCardStyle(), { minHeight: topCardMinHeight }]}
            >
              <View className="flex-row items-center mb-2">
                <Truck size={20} color={colors.text.tertiary} strokeWidth={2} />
                <Text
                  style={{ color: colors.text.tertiary }}
                  className="text-sm font-medium ml-2"
                >
                  Top Carrier
                </Text>
              </View>
              <FigureText desktop={30} mobile={20}
                style={{ color: colors.text.primary }}
                
              >
                {topCarrier.label}
              </FigureText>
              <View className="flex-row items-center mt-2">
                <Text
                  style={{ color: colors.text.secondary }}
                  className="text-base"
                >
                  {topCarrier.ordersShipped} orders shipped
                </Text>
                <View
                  className="ml-3 px-2 py-0.5 rounded"
                  style={{
                    backgroundColor:
                      topCarrier.onTimeRate >= 90
                        ? colors.success + '20'
                        : colors.warning + '20',
                  }}
                >
                  <Text
                    style={{
                      color:
                        topCarrier.onTimeRate >= 90 ? colors.success : colors.warning,
                    }}
                    className="text-sm font-medium"
                  >
                    {topCarrier.onTimeRate}% delivered
                  </Text>
                </View>
              </View>
            </View>
          )}

          {/* KPI Row */}
          <View className="flex-row mt-4" style={{ gap: 12 }}>
            <View
              className="flex-1 rounded-[26px] p-4"
              style={colors.getCardStyle()}
            >
              <View className="flex-row items-center mb-2">
                <Truck size={16} color={colors.text.tertiary} strokeWidth={2} />
                <Text
                  style={{ color: colors.text.tertiary }}
                  className="text-xs font-medium ml-2"
                >
                  Total Shipped
                </Text>
              </View>
              <FigureText desktop={24} mobile={24}
                style={{ color: colors.text.primary }}
                
              >
                {totalShipped}
              </FigureText>
            </View>

            <View
              className="flex-1 rounded-[26px] p-4"
              style={colors.getCardStyle()}
            >
              <View className="flex-row items-center mb-2">
                <CheckCircle size={16} color={colors.text.tertiary} strokeWidth={2} />
                <Text
                  style={{ color: colors.text.tertiary }}
                  className="text-xs font-medium ml-2"
                >
                  Avg Delivery Rate
                </Text>
              </View>
              <FigureText desktop={24} mobile={24}
                style={{
                  color:
                    Number(avgDeliveryRate) >= 90 ? colors.success : colors.text.primary,
                }}
                
              >
                {avgDeliveryRate}%
              </FigureText>
            </View>
          </View>

          {/* Processing Orders */}
          <View
            className="rounded-[26px] p-5 mt-4"
            style={colors.getCardStyle()}
          >
            <View className="flex-row items-center mb-4">
              <Clock size={18} color={colors.text.tertiary} strokeWidth={2} />
              <Text
                style={{ color: colors.text.primary }}
                className="text-base font-bold ml-2"
              >
                Order Status
              </Text>
            </View>
            <View className="flex-row items-center justify-between py-3">
              <Text style={{ color: colors.text.secondary }} className="text-sm">
                Processing
              </Text>
              <Text style={{ color: colors.text.primary }} className="text-sm font-semibold">
                {analytics.processingOrders}
              </Text>
            </View>
            <View
              className="flex-row items-center justify-between py-3"
              style={{ borderTopWidth: 1, borderTopColor: colors.barBg }}
            >
              <Text style={{ color: colors.text.secondary }} className="text-sm">
                Delivered
              </Text>
              <Text style={{ color: colors.success }} className="text-sm font-semibold">
                {analytics.deliveredOrders}
              </Text>
            </View>
            <View
              className="flex-row items-center justify-between py-3"
              style={{ borderTopWidth: 1, borderTopColor: colors.barBg }}
            >
              <Text style={{ color: colors.text.secondary }} className="text-sm">
                Total Orders
              </Text>
              <Text style={{ color: colors.text.primary }} className="text-sm font-bold">
                {analytics.totalOrders}
              </Text>
            </View>
          </View>

          {/* Carrier Performance Table */}
          <View className="mt-4">
            <BreakdownTable
              title="Carrier Performance"
              data={logisticsRows}
              columns={{
                label: 'Carrier',
                value: 'Orders',
                percentage: 'Rate',
              }}
              emptyMessage="No logistics data available"
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
