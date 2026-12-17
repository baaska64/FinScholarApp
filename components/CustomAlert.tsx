import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Modal, Animated } from 'react-native';
import { useColorScheme } from 'nativewind';
import { BlurView } from 'expo-blur';
import { getTheme } from '@/constants/Theme';

type AlertButton = {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

type AlertOptions = {
  title: string;
  message?: string;
  buttons?: AlertButton[];
};

class AlertManager {
  private listener: ((options: AlertOptions | null) => void) | null = null;

  setListener(listener: (options: AlertOptions | null) => void) {
    this.listener = listener;
  }

  alert(title: string, message?: string, buttons?: AlertButton[]) {
    if (this.listener) {
      this.listener({ title, message, buttons: buttons || [{ text: 'OK' }] });
    } else {
      // Fallback if not mounted
      console.warn("CustomAlert not mounted. Alert:", title, message);
    }
  }
  
  close() {
    if (this.listener) {
      this.listener(null);
    }
  }
}

export const AlertService = new AlertManager();

export const CustomAlertProvider = () => {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';
  
  const [config, setConfig] = useState<AlertOptions | null>(null);
  const [visible, setVisible] = useState(false);
  
  const [scaleValue] = useState(new Animated.Value(0.9));
  const [opacityValue] = useState(new Animated.Value(0));

  useEffect(() => {
    AlertService.setListener((options) => {
      if (options) {
        setConfig(options);
        setVisible(true);
        Animated.parallel([
          Animated.spring(scaleValue, {
            toValue: 1,
            friction: 6,
            tension: 40,
            useNativeDriver: true,
          }),
          Animated.timing(opacityValue, {
            toValue: 1,
            duration: 150,
            useNativeDriver: true,
          }),
        ]).start();
      } else {
        closeModal();
      }
    });
    return () => AlertService.setListener(() => {});
  }, []);

  const closeModal = (onCloseCompleted?: () => void) => {
    Animated.parallel([
      Animated.timing(scaleValue, {
        toValue: 0.9,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(opacityValue, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setVisible(false);
      setConfig(null);
      if (onCloseCompleted) {
        // use a small timeout to allow modal to unmount before heavy tasks
        setTimeout(onCloseCompleted, 10);
      }
    });
  };

  if (!visible || !config) return null;

  const buttons = config.buttons || [{ text: 'OK' }];
  // Theme tokens rather than Tailwind slate: slate-800 is the old blue-navy and
  // read as a different app against the graphite dark surfaces.
  const theme = getTheme(isDark);

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={() => closeModal()}>
      <View className="flex-1 justify-center items-center px-6">
        <Animated.View 
            className="absolute inset-0"
            style={{ opacity: opacityValue, backgroundColor: isDark ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.2)' }}
        >
            <BlurView intensity={isDark ? 80 : 50} tint={isDark ? 'dark' : 'light'} style={{ flex: 1 }} />
        </Animated.View>

        <Animated.View 
          style={{
            opacity: opacityValue,
            transform: [{ scale: scaleValue }],
            backgroundColor: isDark ? theme.surfaceSecondary : theme.surface,
            borderWidth: isDark ? 1 : 0,
            borderColor: theme.cardBorder,
          }}
          className={`w-full max-w-sm rounded-[28px] overflow-hidden ${isDark ? '' : 'shadow-2xl shadow-indigo-900/20'}`}
        >
          <View className="p-6 items-center">
            <Text className="font-nunito-black text-xl text-center mb-2" style={{ color: theme.text }}>
              {config.title}
            </Text>
            {!!config.message && (
              <Text className="font-nunito text-base text-center" style={{ color: theme.textSecondary }}>
                {config.message}
              </Text>
            )}
          </View>

          <View className={`${buttons.length > 2 ? 'flex-col' : 'flex-row'}`} style={{ borderTopWidth: 1, borderTopColor: theme.cardBorder }}>
            {buttons.map((btn, index) => {
              const isDestructive = btn.style === 'destructive';
              const isCancel = btn.style === 'cancel';
              
              let textColor = theme.primary;
              if (isDestructive) textColor = theme.error;
              if (isCancel) textColor = theme.textSecondary;
              
              const isLast = index === buttons.length - 1;
              const isStacked = buttons.length > 2;
              
              const divider = isLast
                  ? null
                  : isStacked
                    ? { borderBottomWidth: 1, borderBottomColor: theme.cardBorder }
                    : { borderRightWidth: 1, borderRightColor: theme.cardBorder };

              return (
                <TouchableOpacity
                  key={index}
                  className={`${isStacked ? 'w-full' : 'flex-1'} py-4 items-center justify-center`}
                  style={divider ?? undefined}
                  onPress={() => {
                    closeModal(() => {
                      if (btn.onPress) btn.onPress();
                    });
                  }}
                >
                  <Text className="font-nunito-bold text-base" style={{ color: textColor }}>
                    {btn.text}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};
