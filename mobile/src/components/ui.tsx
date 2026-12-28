import { Image } from "expo-image";
import { Link, type Href } from "expo-router";
import { useContext, useState, type ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  type SwitchProps, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { HeaderShownContext } from "expo-router/react-navigation";
import { BottomTabBarHeightContext } from "expo-router/tabs";
import { FONT } from "@/lib/fonts";
import { useHydrated } from "@/lib/hydrated";
import { useFontScale } from "@/lib/fontScale";
import { isRTL, t, type TKey } from "@/lib/i18n";
import { avatarColors, radius, softShadow, space, useTheme } from "@/lib/theme";

export function Screen({ children, scroll = true, onRefresh, refreshing = false, padded = true }: {
  children: ReactNode; scroll?: boolean; onRefresh?: () => void; refreshing?: boolean; padded?: boolean;
}) {
  const c = useTheme();
  // Keep content out of the notch / Dynamic Island / home indicator: pad the top only when
  // no navigation header does it, and the bottom only when no tab bar does it.
  const headerShown = useContext(HeaderShownContext);
  const inTabs = useContext(BottomTabBarHeightContext) !== undefined;
  const edges: Edge[] = ["left", "right"];
  if (!headerShown) edges.push("top");
  if (!inTabs) edges.push("bottom");
  // Comfortable reading width on iPad and desktop web.
  const style: ViewStyle = { padding: padded ? space(4) : 0, gap: space(3), width: "100%", maxWidth: 760, alignSelf: "center" };
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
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

export function Txt({ children, muted, size = 15, bold, style, numberOfLines, selectable, accessibilityRole }: {
  children: ReactNode; muted?: boolean; size?: number; bold?: boolean; style?: TextStyle; numberOfLines?: number; selectable?: boolean;
  accessibilityRole?: "header" | "text";
}) {
  const c = useTheme();
  const k = useFontScale();
  return (
    <Text accessibilityRole={accessibilityRole} maxFontSizeMultiplier={1.6} numberOfLines={numberOfLines} selectable={selectable} style={[{ color: muted ? c.muted : c.text, fontSize: size * k, fontFamily: bold ? FONT.bold : FONT.regular, textAlign: "auto", writingDirection: isRTL() ? "rtl" : "ltr" }, style]}>
      {children}
    </Text>
  );
}

export function H({ children }: { children: ReactNode }) {
  return <Txt size={20} bold accessibilityRole="header">{children}</Txt>;
}

export function Button({ title, onPress, variant = "primary", loading, disabled, icon, style, accessibilityLabel }: {
  title: string; onPress?: () => void; variant?: "primary" | "secondary" | "danger" | "ghost";
  loading?: boolean; disabled?: boolean; icon?: IconName; style?: ViewStyle; accessibilityLabel?: string;
}) {
  const c = useTheme();
  const bg = variant === "primary" ? c.primary : variant === "danger" ? c.dangerSoft : variant === "secondary" ? c.primarySoft : "transparent";
  const fg = variant === "primary" ? c.primaryText : variant === "danger" ? c.danger : c.primary;
  const k = useFontScale();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [{
        backgroundColor: bg, borderRadius: 999, paddingVertical: space(3.5), paddingHorizontal: space(5),
        alignItems: "center", justifyContent: "center", flexDirection: "row", gap: space(2),
        opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.98 : 1 }],
      }, variant === "primary" && !disabled ? { shadowColor: c.primary, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 } : null, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <>{icon ? <Icon name={icon} size={18 * Math.min(k, 1.3)} color={fg} /> : null}<Text maxFontSizeMultiplier={1.6} style={{ color: fg, fontFamily: FONT.bold, fontSize: 16 * k }}>{title}</Text></>
      )}
    </Pressable>
  );
}

export function Input({ label, ...props }: TextInputProps & { label?: string }) {
  const c = useTheme();
  const [focused, setFocused] = useState(false);
  const k = useFontScale();
  return (
    <View style={{ gap: space(1.5) }}>
      {label ? <Txt muted size={13} style={{ paddingHorizontal: space(1) }}>{label}</Txt> : null}
      <TextInput
        placeholderTextColor={c.muted}
        accessibilityLabel={props.accessibilityLabel ?? label}
        {...props}
        onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
        style={[{
          backgroundColor: c.card, color: c.text, borderColor: focused ? c.primary : c.border, borderWidth: 1.5, borderRadius: 16,
          paddingHorizontal: space(4), paddingVertical: space(3.5), fontSize: 16 * k, fontFamily: FONT.regular,
          textAlign: isRTL() ? "right" : "left", writingDirection: isRTL() ? "rtl" : "ltr",
          minHeight: props.multiline ? 120 : undefined, textAlignVertical: props.multiline ? "top" : "center",
        }, props.style]}
      />
    </View>
  );
}

/** `href` makes the card a real link (<a> on the web, crawlable); `onPress` a button. */
export function Card({ children, onPress, href, style, accessibilityLabel }: {
  children: ReactNode; onPress?: () => void; href?: Href; style?: ViewStyle; accessibilityLabel?: string;
}) {
  const c = useTheme();
  const base: ViewStyle = { backgroundColor: c.card, borderRadius: radius, padding: space(4), gap: space(2), ...softShadow(c) };
  if (href) {
    return (
      <Link href={href} asChild>
        {/* Link's Slot passes only plain styles through (no pressed-state function). */}
        <Pressable accessibilityLabel={accessibilityLabel} style={StyleSheet.flatten([base, style])}>
          {children}
        </Pressable>
      </Link>
    );
  }
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
      style={({ pressed }) => [base, { transform: [{ scale: pressed ? 0.985 : 1 }] }, style]}>
      {children}
    </Pressable>
  );
}

/** Soft gradient banner used at the top of key screens. */
export function Hero({ title, subtitle, icon, children }: { title: string; subtitle?: string; icon?: IconName; children?: ReactNode }) {
  const c = useTheme();
  return (
    <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ borderRadius: radius + 4, padding: space(5), gap: space(2) }}>
      <Row style={{ justifyContent: "space-between" }}>
        <View style={{ flex: 1, gap: space(1) }}>
          <Txt bold size={20} accessibilityRole="header" style={{ color: c.heroText }}>{title}</Txt>
          {subtitle ? <Txt size={14} style={{ color: c.heroText, opacity: 0.8 }}>{subtitle}</Txt> : null}
        </View>
        {icon ? (
          <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: c.card, alignItems: "center", justifyContent: "center", ...softShadow(c) }}>
            <Icon name={icon} size={32} color={c.primary} />
          </View>
        ) : null}
      </Row>
      {children}
    </LinearGradient>
  );
}

export type IconName = keyof typeof Ionicons.glyphMap;

/** Ionicons glyph. On the web it waits for hydration (the prerendered HTML has no icon font),
 *  keeping the same box so nothing shifts. Decorative unless `label` is given. */
export function Icon({ name, size = 18, color, label, style }: { name: IconName; size?: number; color?: string; label?: string; style?: TextStyle }) {
  const c = useTheme();
  const hydrated = useHydrated();
  if (!hydrated) return <View style={{ width: size, height: size }} />;
  return label
    ? <Ionicons name={name} size={size} color={color ?? c.text} style={style} accessibilityLabel={label} />
    : <Ionicons name={name} size={size} color={color ?? c.text} style={style} accessibilityElementsHidden importantForAccessibility="no" />;
}

/** Small icon + text line (section labels, meta rows). */
export function IconText({ icon, children, color, size = 15, bold, muted }: { icon: IconName; children: ReactNode; color?: string; size?: number; bold?: boolean; muted?: boolean }) {
  const c = useTheme();
  const k = useFontScale();
  const tint = color ?? (muted ? c.muted : c.text);
  return (
    <Row gap={1.5}>
      <Icon name={icon} size={Math.round(size * 1.1 * k)} color={tint} />
      <Txt size={size} bold={bold} muted={muted} style={{ color: tint, flexShrink: 1 }}>{children}</Txt>
    </Row>
  );
}

export function Row({ children, gap = 2, style }: { children: ReactNode; gap?: number; style?: ViewStyle }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap: space(gap) }, style]}>{children}</View>;
}

const TITLES = /^(الشيخة?|الشيخ|أ\.?|ا\.|د\.?|الدكتورة?|الأستاذة?|الاستاذة?|المفسرة?|dr\.?|sheikh|mr\.?|mrs\.?|ms\.?)$/i;
/** First letter of the person's name, skipping titles like «الشيخ» or «أ.». */
export function initialOf(name?: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const word = words.find((w) => !TITLES.test(w)) ?? words[0] ?? "?";
  return word.charAt(0).toUpperCase();
}

export function Avatar({ uri, name, size = 48 }: { uri?: string | null; name?: string | null; size?: number }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />;
  const [bg, fg] = avatarColors(name ?? "?");
  return (
    <View accessibilityElementsHidden importantForAccessibility="no"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: fg, fontFamily: FONT.bold, fontSize: size / 2.3, lineHeight: size / 1.6 }}>{initialOf(name)}</Text>
    </View>
  );
}

export function Stars({ value, count }: { value: number; count?: number }) {
  const c = useTheme();
  const k = useFontScale();
  return (
    <View accessible accessibilityLabel={`${Number(value).toFixed(1)} / 5`} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name={i <= Math.round(value) ? "star" : "star-outline"} size={13 * k} color={c.star} />
      ))}
      <Text style={{ color: c.muted, fontSize: 13 * k, fontFamily: FONT.regular }}> {Number(value).toFixed(1)}{count != null ? ` (${count})` : ""}</Text>
    </View>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const c = useTheme();
  return (
    <Row gap={3}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Pressable key={i} onPress={() => onChange(i)} hitSlop={8} accessibilityRole="button"
          accessibilityLabel={t("a11yStarOf", { n: i })} accessibilityState={{ selected: i === value }}>
          <Icon name={i <= value ? "star" : "star-outline"} size={34} color={c.star} />
        </Pressable>
      ))}
    </Row>
  );
}

export function Badge({ text, tone = "muted" }: { text: string; tone?: "muted" | "success" | "danger" | "accent" }) {
  const c = useTheme();
  const [color, bg] = tone === "success" ? [c.success, c.successSoft] : tone === "danger" ? [c.danger, c.dangerSoft]
    : tone === "accent" ? [c.primary, c.primarySoft] : [c.muted, c.border];
  const k = useFontScale();
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: space(3), paddingVertical: space(1) }}>
      <Text style={{ color, fontSize: 12 * k, fontFamily: FONT.bold }}>{text}</Text>
    </View>
  );
}

export function Chip({ text, selected, onPress, icon }: {
  text: string; selected?: boolean; onPress?: () => void; icon?: keyof typeof Ionicons.glyphMap;
}) {
  const c = useTheme();
  const k = useFontScale();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected }} style={({ pressed }) => ({
      paddingHorizontal: space(4), paddingVertical: space(2.5), borderRadius: 999,
      backgroundColor: selected ? c.primary : c.card, borderWidth: 1.5, borderColor: selected ? c.primary : c.border,
      transform: [{ scale: pressed ? 0.97 : 1 }],
      ...(icon ? { flexDirection: "row" as const, alignItems: "center" as const, gap: space(1.5) } : {}),
    })}>
      {icon ? <Ionicons name={icon} size={16 * k} color={selected ? c.primaryText : c.text} accessibilityElementsHidden importantForAccessibility="no" /> : null}
      <Text maxFontSizeMultiplier={1.6} style={{ color: selected ? c.primaryText : c.text, fontFamily: FONT.bold, fontSize: 14 * k }}>{text}</Text>
    </Pressable>
  );
}

export function Empty({ text }: { text?: string }) {
  const c = useTheme();
  return (
    <View style={{ padding: space(10), alignItems: "center", gap: space(3) }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.primarySoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name="file-tray-outline" size={32} color={c.primary} />
      </View>
      <Txt muted>{text ?? t("empty")}</Txt>
    </View>
  );
}

/** A list that failed to load: says so and offers a retry (the web has no pull to refresh). Nothing when `error` is null. */
export function LoadError({ error, onRetry }: { error: TKey | null; onRetry: () => void }) {
  if (!error) return null;
  return (
    <Card>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite">
        <IconText icon="cloud-offline-outline" muted>{t(error)}</IconText>
      </View>
      <Button title={t("retry")} icon="refresh" variant="secondary" onPress={onRetry} />
    </Card>
  );
}

export function Loading() {
  const c = useTheme();
  return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}><ActivityIndicator color={c.primary} /></View>;
}

export function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card style={{ flex: 1, minWidth: 140 }}>
      <Txt muted size={12}>{label}</Txt>
      <Txt size={24} bold>{value}</Txt>
    </Card>
  );
}

export function Verified({ size = 18 }: { size?: number }) {
  const c = useTheme();
  return <Ionicons name="checkmark-circle" size={size} color={c.success} accessibilityLabel={t("verified")} />;
}

/** On/off switch in brand colours. Laid out left-to-right on purpose: in RTL,
 *  react-native-web otherwise pushes the knob outside its track. */
export function Toggle(props: SwitchProps) {
  const c = useTheme();
  return (
    <View style={{ direction: "ltr", flexShrink: 0 }}>
      <Switch
        trackColor={{ false: c.border, true: c.primary }}
        thumbColor={c.switchThumb}
        {...({ activeThumbColor: c.switchThumb } as object)}
        ios_backgroundColor={c.border}
        {...props}
      />
    </View>
  );
}
