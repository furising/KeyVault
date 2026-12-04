import { useState, useMemo, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useGroupStore } from "@/stores/groupStore";
import type { CreatePasswordInput, PasswordEntry } from "@/lib/api";
import { ChevronDown, Eye, EyeOff, RefreshCw, ShieldCheck, X } from "lucide-react";
import { getPasswordStrength } from "@/lib/passwordStrength";
import { generatePassword, DEFAULT_OPTIONS, type GenerateOptions } from "@/lib/passwordGenerator";
import { totpApi } from "@/lib/api";
import { useResponsive } from "@/hooks/useResponsive";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { IS_DESKTOP } from "@/lib/platform";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { cn } from "@/lib/utils";

interface PasswordFormProps {
  open: boolean;
  onClose: () => void;
  /** 返回 true 表示保存成功，表单才会关闭；失败时保留输入便于重试 */
  onSubmit: (input: CreatePasswordInput) => Promise<boolean> | boolean;
  initialData?: PasswordEntry | null;
  defaultGroupId?: number | null;
}

type RequiredField = "app_name" | "username" | "password";
type FieldErrors = Partial<Record<RequiredField, string>>;
const REQUIRED_FIELDS: RequiredField[] = ["app_name", "username", "password"];

/** 从顶部把手下拉关闭抽屉：跟手位移 + 阈值判定，仅作用于把手区域 */
function usePullToDismiss(onDismiss: () => void, enabled: boolean) {
  const startY = useRef<number | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!enabled) return;
      startY.current = e.clientY;
      setDragging(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [enabled],
  );

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (startY.current === null) return;
    const dy = e.clientY - startY.current;
    if (dy > 0) setOffset(Math.min(dy, 320));
  }, []);

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (startY.current === null) return;
      const dy = e.clientY - startY.current;
      startY.current = null;
      setDragging(false);
      setOffset(0);
      if (dy > 110) onDismiss();
    },
    [onDismiss],
  );

  return {
    offset,
    dragging,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
    },
  };
}

/** 密码表单弹窗 - 移动端全屏抽屉（竖向分层），桌面端居中浮层 */
export default function PasswordForm({ open, onClose, onSubmit, initialData, defaultGroupId }: PasswordFormProps) {
  const { groups, ungroupedName } = useGroupStore();
  const { isMobile, isTablet } = useResponsive();
  const compact = isMobile || isTablet;
  const [showPwd, setShowPwd] = useState(false);
  const [genOpen, setGenOpen] = useState(false);
  const [genOptions, setGenOptions] = useState<GenerateOptions>(DEFAULT_OPTIONS);
  const [totpInput, setTotpInput] = useState("");
  const [totpError, setTotpError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [moreOpen, setMoreOpen] = useState(false);
  const fieldRefs = useRef<Partial<Record<RequiredField, HTMLInputElement | null>>>({});
  const [form, setForm] = useState<CreatePasswordInput>({
    app_name: initialData?.app_name ?? "",
    username: initialData?.username ?? "",
    password: initialData?.password ?? "",
    url: initialData?.url ?? "",
    email: initialData?.email ?? "",
    description: initialData?.description ?? "",
    group_id: initialData?.group_id ?? defaultGroupId ?? null,
    totp_secret: initialData?.totp_secret ?? null,
  });

  /** 表单状态由父组件通过 key 重新挂载来重置，避免 effect 内 setState */
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) onClose();
  };

  const update = (field: string, value: string | number | null) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const clearError = (field: RequiredField) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  // 密码强度实时计算
  const strength = useMemo(() => getPasswordStrength(form.password), [form.password]);

  // 生成器预览
  const genPreview = useMemo(() => generatePassword(genOptions), [genOptions]);

  const handleApplyGenerated = () => {
    update("password", genPreview);
    clearError("password");
    setGenOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const nextErrors: FieldErrors = {};
    if (!form.app_name.trim()) nextErrors.app_name = "请输入应用名";
    if (!form.username.trim()) nextErrors.username = "请输入账号或邮箱";
    if (!form.password.trim()) nextErrors.password = "请输入密码";
    setErrors(nextErrors);
    const firstInvalid = REQUIRED_FIELDS.find((field) => nextErrors[field]);
    if (firstInvalid) {
      fieldRefs.current[firstInvalid]?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const ok = await onSubmit(form);
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const focusFirstField = (e: Event) => {
    e.preventDefault();
    // 抽屉 slide-in 动画（约 300ms）结束后再聚焦，避免键盘弹起动画与抽屉动画叠加，
    // 造成 visualViewport 高度在动画中途被采样、抽屉高度被定格在中间态
    window.setTimeout(() => fieldRefs.current.app_name?.focus({ preventScroll: true }), 320);
  };

  const isEdit = !!initialData;
  const pull = usePullToDismiss(onClose, compact);
  /** 可视区尺寸：键盘弹起时抽屉高度必须跟随 visualViewport，而非不会缩小的 dvh */
  const viewport = useVisualViewport();

  /** 共享字段：应用名 */
  const appNameField = (
    <div className="space-y-1.5">
      <Label htmlFor="kv-app-name" className="text-xs font-medium text-muted-foreground">
        应用名{" "}
        <span className="text-destructive" aria-label="必填">
          *
        </span>
      </Label>
      <Input
        id="kv-app-name"
        ref={(el) => {
          fieldRefs.current.app_name = el;
        }}
        required
        aria-invalid={!!errors.app_name}
        aria-describedby={errors.app_name ? "kv-app-name-error" : undefined}
        placeholder="如：GitHub"
        className={cn("h-11", errors.app_name && "border-destructive")}
        value={form.app_name}
        onChange={(e) => {
          update("app_name", e.target.value);
          clearError("app_name");
        }}
      />
      {errors.app_name && (
        <p id="kv-app-name-error" role="alert" className="text-xs text-destructive">
          {errors.app_name}
        </p>
      )}
    </div>
  );

  /** 共享字段：账号 */
  const usernameField = (
    <div className="space-y-1.5">
      <Label htmlFor="kv-username" className="text-xs font-medium text-muted-foreground">
        账号{" "}
        <span className="text-destructive" aria-label="必填">
          *
        </span>
      </Label>
      <Input
        id="kv-username"
        ref={(el) => {
          fieldRefs.current.username = el;
        }}
        required
        aria-invalid={!!errors.username}
        aria-describedby={errors.username ? "kv-username-error" : undefined}
        placeholder="用户名 / 邮箱"
        className={cn("h-11", errors.username && "border-destructive")}
        value={form.username}
        onChange={(e) => {
          update("username", e.target.value);
          clearError("username");
        }}
      />
      {errors.username && (
        <p id="kv-username-error" role="alert" className="text-xs text-destructive">
          {errors.username}
        </p>
      )}
    </div>
  );

  /** 共享字段：密码（生成 / 显隐按钮均为 44px 触控区） */
  const passwordField = (
    <div className="space-y-1.5">
      <Label htmlFor="kv-password" className="text-xs font-medium text-muted-foreground">
        密码{" "}
        <span className="text-destructive" aria-label="必填">
          *
        </span>
      </Label>
      <div className="flex items-center gap-2">
        <Input
          id="kv-password"
          ref={(el) => {
            fieldRefs.current.password = el;
          }}
          type={showPwd ? "text" : "password"}
          required
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? "kv-password-error" : undefined}
          placeholder="登录密码"
          className={cn("h-11 min-w-0 flex-1", errors.password && "border-destructive")}
          value={form.password}
          onChange={(e) => {
            update("password", e.target.value);
            clearError("password");
          }}
        />
        <Popover open={genOpen} onOpenChange={setGenOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="生成密码"
              title="生成密码"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-input text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-[min(18rem,calc(100vw-2rem))]" align="end">
            <div className="space-y-3">
              <div className="text-sm font-medium">生成密码</div>
              <div className="break-all rounded-md bg-muted/50 p-2 font-mono text-xs leading-relaxed">{genPreview}</div>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">长度</span>
                  <span className="font-medium">{genOptions.length}</span>
                </div>
                <Slider
                  value={[genOptions.length]}
                  onValueChange={([v]) => setGenOptions((o) => ({ ...o, length: v }))}
                  min={8}
                  max={64}
                  step={1}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <ToggleOption
                  label="大写 A-Z"
                  checked={genOptions.uppercase}
                  onChange={(v) => setGenOptions((o) => ({ ...o, uppercase: v }))}
                />
                <ToggleOption
                  label="小写 a-z"
                  checked={genOptions.lowercase}
                  onChange={(v) => setGenOptions((o) => ({ ...o, lowercase: v }))}
                />
                <ToggleOption
                  label="数字 0-9"
                  checked={genOptions.digits}
                  onChange={(v) => setGenOptions((o) => ({ ...o, digits: v }))}
                />
                <ToggleOption
                  label="符号 !@#"
                  checked={genOptions.symbols}
                  onChange={(v) => setGenOptions((o) => ({ ...o, symbols: v }))}
                />
              </div>
              <Button size="sm" className="h-10 w-full" onClick={handleApplyGenerated}>
                使用此密码
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        <button
          type="button"
          aria-label={showPwd ? "隐藏密码" : "显示密码"}
          title={showPwd ? "隐藏密码" : "显示密码"}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-input text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          onClick={() => setShowPwd(!showPwd)}
        >
          {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {form.password && strength.label && (
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full transition-all duration-300", strength.color)}
              style={{ width: `${strength.score}%` }}
            />
          </div>
          <span className={cn("text-xs font-medium", strength.color.replace("bg-", "text-"))}>{strength.label}</span>
        </div>
      )}
      {errors.password && (
        <p id="kv-password-error" role="alert" className="text-xs text-destructive">
          {errors.password}
        </p>
      )}
    </div>
  );

  /** 共享字段：分组 */
  const groupField = (
    <div className="space-y-1.5">
      <Label htmlFor="kv-group" className="text-xs font-medium text-muted-foreground">
        分组
      </Label>
      <Select
        value={form.group_id != null ? String(form.group_id) : "none"}
        onValueChange={(v) => update("group_id", v === "none" ? null : Number(v))}
      >
        <SelectTrigger id="kv-group" className="h-11 w-full">
          <SelectValue placeholder="选择分组" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">{ungroupedName}</SelectItem>
          {groups.map((g) => (
            <SelectItem key={g.id} value={String(g.id)}>
              {g.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  /** 共享字段：地址 */
  const urlField = (
    <div className="space-y-1.5">
      <Label htmlFor="kv-url" className="text-xs font-medium text-muted-foreground">
        地址
      </Label>
      <Input
        id="kv-url"
        placeholder="https://example.com"
        className="h-11"
        value={form.url ?? ""}
        onChange={(e) => update("url", e.target.value)}
      />
    </div>
  );

  /** 共享字段：邮箱 */
  const emailField = (
    <div className="space-y-1.5">
      <Label htmlFor="kv-email" className="text-xs font-medium text-muted-foreground">
        邮箱
      </Label>
      <Input
        id="kv-email"
        placeholder="关联邮箱"
        className="h-11"
        value={form.email ?? ""}
        onChange={(e) => update("email", e.target.value)}
      />
    </div>
  );

  /** 共享字段：描述 */
  const descriptionField = (
    <div className="space-y-1.5">
      <Label htmlFor="kv-description" className="text-xs font-medium text-muted-foreground">
        描述
      </Label>
      <Textarea
        id="kv-description"
        placeholder="备注信息"
        value={form.description ?? ""}
        onChange={(e) => update("description", e.target.value)}
        rows={2}
        className="min-h-[88px] resize-none"
      />
    </div>
  );

  /** 共享字段：两步验证密钥 */
  const totpField = (
    <div className="space-y-1.5">
      <Label htmlFor="kv-totp" className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5" />
        两步验证密钥 (TOTP)
      </Label>
      <Input
        id="kv-totp"
        placeholder="Base32 密钥或 otpauth:// URI"
        className="h-11 font-mono text-xs sm:text-sm"
        value={totpInput}
        onChange={(e) => {
          const val = e.target.value;
          setTotpInput(val);
          setTotpError("");
          if (val.startsWith("otpauth://")) {
            totpApi
              .parseUri(val)
              .then((secret) => {
                setTotpInput(secret);
                update("totp_secret", secret || null);
              })
              .catch((err) => setTotpError(String(err)));
          } else {
            update("totp_secret", val.trim() || null);
          }
        }}
      />
      {totpError && (
        <p role="alert" className="text-xs text-destructive">
          {totpError}
        </p>
      )}
      {totpInput && !totpError && <p className="text-xs text-muted-foreground">已设置 TOTP 密钥，详情页将显示验证码</p>}
    </div>
  );

  /** 共享字段：选填区（移动端折叠） */
  const moreFields = (
    <div className="space-y-4">
      {groupField}
      {urlField}
      {emailField}
      {descriptionField}
      {totpField}
    </div>
  );

  const submitButton = (
    <Button
      type="submit"
      className="gradient-primary h-12 w-full rounded-xl border-0 text-sm font-medium text-white shadow-md hover:brightness-110 disabled:opacity-60"
      disabled={submitting}
    >
      {submitting ? "保存中..." : isEdit ? "保存更改" : "保存密码"}
    </Button>
  );

  // ===== 移动端 / 平板端：从底部抽出、铺满全屏的抽屉 =====
  if (compact) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side="bottom"
          onOpenAutoFocus={focusFirstField}
          className="inset-x-0 top-0 gap-0 overflow-hidden rounded-none border-0 bg-transparent p-0 shadow-none [&>button]:hidden"
          style={{
            // 键盘弹起时 dvh 不随可视区缩小，必须用 visualViewport 高度，否则抽屉被顶出屏幕
            height: viewport.height ? `${viewport.height}px` : "100dvh",
            maxHeight: viewport.height ? `${viewport.height}px` : "100dvh",
          }}
        >
          <div
            className="flex h-full flex-col bg-background pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
            style={{
              // adjustPan 时可视区会相对布局视口偏移，用 offsetTop 补偿，保证抽屉始终贴合可视区
              transform: `translateY(${viewport.offsetTop + pull.offset}px)`,
              transition: pull.dragging ? "none" : "transform 220ms ease-out",
            }}
          >
            {/* 顶部：状态栏安全区 + 下拉把手 + 标题 + 关闭 */}
            <header className="shrink-0 border-b border-border/60 bg-background pt-[env(safe-area-inset-top,0px)]">
              {/* 桌面端无边框窗口：窗口控制按钮浮在内容之上，预留 28px 拖拽带避开 */}
              {IS_DESKTOP && (
                <div
                  className="h-7 w-full cursor-grab border-b border-border/60 active:cursor-grabbing"
                  data-tauri-drag-region
                  onMouseDown={() => getCurrentWindow().startDragging()}
                />
              )}
              <div
                role="presentation"
                className="flex h-11 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
                {...pull.handlers}
              >
                <span className="h-1 w-10 rounded-full bg-muted-foreground/40" aria-hidden="true" />
              </div>
              <div className="flex items-start justify-between gap-3 px-4 pb-3">
                <div className="min-w-0">
                  <SheetTitle className="text-base leading-tight">{isEdit ? "编辑密码" : "添加密码"}</SheetTitle>
                  <p className="mt-0.5 text-xs text-muted-foreground">保存一条新账户信息</p>
                </div>
                <button
                  type="button"
                  aria-label="关闭"
                  onClick={onClose}
                  className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </header>

            <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
              {/* 表单滚动区 */}
              <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-5 pt-4">
                <div className="mb-2.5 flex items-center gap-2">
                  <span className="text-xs font-medium">必填信息</span>
                  <span className="text-[11px] text-muted-foreground">3 项</span>
                </div>
                <div className="space-y-3.5">
                  {appNameField}
                  {usernameField}
                  {passwordField}
                </div>

                <div className="mt-5 border-t border-border/60 pt-2">
                  <button
                    type="button"
                    aria-expanded={moreOpen}
                    aria-controls="kv-more-fields"
                    onClick={() => setMoreOpen((v) => !v)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg py-2.5 text-left transition-colors hover:bg-accent/40"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-medium">更多信息</span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        分组 · 地址 · 邮箱 · 描述 · TOTP
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-primary">
                      {moreOpen ? "收起" : "展开"}
                      <ChevronDown className={cn("h-4 w-4 transition-transform", moreOpen && "rotate-180")} />
                    </span>
                  </button>
                  {moreOpen && (
                    <div id="kv-more-fields" className="space-y-4 pb-1 pt-2">
                      {moreFields}
                    </div>
                  )}
                </div>
              </div>

              {/* 底部固定操作栏：始终可见，避开手势条 */}
              <div className="shrink-0 border-t border-border/60 bg-background px-4 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] pt-3">
                {submitButton}
              </div>
            </form>
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  // ===== 桌面端：保留原居中浮层与双列布局 =====
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-[480px]"
        onOpenAutoFocus={focusFirstField}
      >
        <DialogHeader>
          <DialogTitle className="text-lg">{isEdit ? "编辑密码" : "添加密码"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-3">
            {appNameField}
            {groupField}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {usernameField}
            {passwordField}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {urlField}
            {emailField}
          </div>
          {descriptionField}
          {totpField}
          <DialogFooter className="pt-2">
            <Button type="button" variant="ghost" onClick={onClose} className="h-11">
              取消
            </Button>
            {submitButton}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** 生成器选项开关 */
function ToggleOption({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-md border px-2 py-1.5">
      <span className="text-xs">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} className="scale-75" />
    </div>
  );
}
