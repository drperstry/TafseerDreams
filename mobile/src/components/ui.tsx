import { Image } from "expo-image";
import type { ReactNode } from "react";
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FONT } from "@/lib/fonts";
import { isRTL, t } from "@/lib/i18n";
import { radius, space, useTheme } from "@/lib/theme";

export function Screen({ children, scroll = true, onRefresh, refreshing = false, padded = true }: {
  children: ReactNode; scroll?: boolean; onRefresh?: () => void; refreshing?: boolean; padded?: boolean;
}) {
  const c = useTheme();
  const style = { padding: padded ? space(4) : 0, gap: space(3) };
  return (
    <SafeAreaView edges={["bottom"]} style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={style}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, style]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Txt({ children, muted, size = 15, bold, style, numberOfLines, selectable }: {
  children: ReactNode; muted?: boolean; size?: number; bold?: boolean; style?: TextStyle; numberOfLines?: number; selectable?: boolean;
}) {
  const c = useTheme();
  return (
    <Text numberOfLines={numberOfLines} selectable={selectable} style={[{ color: muted ? c.muted : c.text, fontSize: size, fontFamily: bold ? FONT.bold : FONT.regular, textAlign: "auto", writingDirection: isRTL() ? "rtl" : "ltr" }, style]}>
      {children}
    </Text>
  );
}

export function H({ children }: { children: ReactNode }) {
  return <Txt size={20} bold>{children}</Txt>;
}

export function Button({ title, onPress, variant = "primary", loading, disabled, icon, style }: {
  title: string; onPress?: () => void; variant?: "primary" | "secondary" | "danger" | "ghost";
  loading?: boolean; disabled?: boolean; icon?: string; style?: ViewStyle;
}) {
  const c = useTheme();
  const bg = variant === "primary" ? c.primary : variant === "danger" ? c.danger : variant === "secondary" ? c.card : "transparent";
  const fg = variant === "primary" ? c.primaryText : variant === "danger" ? "#fff" : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [{
        backgroundColor: bg, borderRadius: radius, paddingVertical: space(3.5), paddingHorizontal: space(4),
        alignItems: "center", justifyContent: "center", flexDirection: "row", gap: space(2),
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        borderWidth: variant === "secondary" ? 1 : 0, borderColor: c.border,
      }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <Text style={{ color: fg, fontFamily: FONT.bold, fontSize: 16 }}>{icon ? `${icon}  ` : ""}{title}</Text>
      )}
    </Pressable>
  );
}

export function Input({ label, ...props }: TextInputProps & { label?: string }) {
  const c = useTheme();
  return (
    <View style={{ gap: space(1.5) }}>
      {label ? <Txt muted size={13}>{label}</Txt> : null}
      <TextInput
        placeholderTextColor={c.muted}
        {...props}
        style={[{
          backgroundColor: c.card, color: c.text, borderColor: c.border, borderWidth: 1, borderRadius: radius,
          paddingHorizontal: space(3.5), paddingVertical: space(3), fontSize: 16, fontFamily: FONT.regular,
          textAlign: isRTL() ? "right" : "left", writingDirection: isRTL() ? "rtl" : "ltr",
          minHeight: props.multiline ? 120 : undefined, textAlignVertical: props.multiline ? "top" : "center",
        }, props.style]}
      />
    </View>
  );
}

export function Card({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: ViewStyle }) {
  const c = useTheme();
  const base: ViewStyle = { backgroundColor: c.card, borderRadius: radius, padding: space(4), gap: space(2), borderWidth: StyleSheet.hairlineWidth, borderColor: c.border };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return <Pressable onPress={onPress} style={({ pressed }) => [base, { opacity: pressed ? 0.9 : 1 }, style]}>{children}</Pressable>;
}

export function Row({ children, gap = 2, style }: { children: ReactNode; gap?: number; style?: ViewStyle }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap: space(gap) }, style]}>{children}</View>;
}

export function Avatar({ uri, name, size = 48 }: { uri?: string | null; name?: string | null; size?: number }) {
  const c = useTheme();
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#0B1026", fontWeight: "800", fontSize: size / 2.4 }}>{(name ?? "?").trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function Stars({ value, count }: { value: number; count?: number }) {
  const c = useTheme();
  return (
    <Text style={{ color: c.accent, fontSize: 13 }}>
      {"★".repeat(Math.round(value))}{"☆".repeat(5 - Math.round(value))}
      <Text style={{ color: c.muted }}> {Number(value).toFixed(1)}{count != null ? ` (${count})` : ""}</Text>
    </Text>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const c = useTheme();
  return (
    <Row gap={3}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Pressable key={i} onPress={() => onChange(i)} hitSlop={8}>
          <Text style={{ fontSize: 32, color: c.accent }}>{i <= value ? "★" : "☆"}</Text>
        </Pressable>
      ))}
    </Row>
  );
}

export function Badge({ text, tone = "muted" }: { text: string; tone?: "muted" | "success" | "danger" | "accent" }) {
  const c = useTheme();
  const color = tone === "success" ? c.success : tone === "danger" ? c.danger : tone === "accent" ? c.accent : c.muted;
  return (
    <View style={{ borderColor: color, borderWidth: 1, borderRadius: 999, paddingHorizontal: space(2.5), paddingVertical: 2 }}>
      <Text style={{ color, fontSize: 12, fontFamily: FONT.bold }}>{text}</Text>
    </View>
  );
}

export function Chip({ text, selected, onPress }: { text: string; selected?: boolean; onPress?: () => void }) {
  const c = useTheme();
  return (
    <Pressable onPress={onPress} style={{
      paddingHorizontal: space(3.5), paddingVertical: space(2), borderRadius: 999,
      backgroundColor: selected ? c.primary : c.card, borderWidth: 1, borderColor: selected ? c.primary : c.border,
    }}>
      <Text style={{ color: selected ? c.primaryText : c.text, fontFamily: FONT.bold }}>{text}</Text>
    </Pressable>
  );
}

export function Empty({ text }: { text?: string }) {
  return <View style={{ padding: space(10), alignItems: "center" }}><Txt muted>🌙 {text ?? t("empty")}</Txt></View>;
}

export function Loading() {
  const c = useTheme();
  return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}><ActivityIndicator color={c.accent} /></View>;
}

export function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card style={{ flex: 1, minWidth: 140 }}>
      <Txt muted size={12}>{label}</Txt>
      <Txt size={22} bold>{value}</Txt>
    </Card>
  );
}
