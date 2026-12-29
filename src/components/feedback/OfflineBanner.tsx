import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { WifiOff, RefreshCw } from 'lucide-react-native';
import { FONTS } from '../../constants/theme';

export interface OfflineBannerProps {
  message?: string | null;
  onRetry?: () => void;
}

export const OfflineBanner: React.FC<OfflineBannerProps> = ({
  message,
  onRetry,
}) => {
  return (
    <View style={styles.banner}>
      <View style={styles.left}>
        <WifiOff size={16} color="#B45309" />
        <Text style={styles.text} numberOfLines={2}>
          {message || 'Kamu sedang offline — menampilkan data terakhir.'}
        </Text>
      </View>
      {onRetry ? (
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={onRetry}
          activeOpacity={0.75}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <RefreshCw size={12} color="#92400E" />
          <Text style={styles.retryText}>Coba Lagi</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  text: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#92400E',
    lineHeight: 17,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  retryText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#92400E',
  },
});

export default OfflineBanner;
