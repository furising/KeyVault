import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useGroupStore } from "@/stores/groupStore";
import type { CreatePasswordInput, PasswordEntry } from "@/lib/api";
import { Eye, EyeOff, RefreshCw, ShieldCheck } from "lucide-react";
import { getPasswordStrength } from "@/lib/passwordStrength";
import { generatePassword, DEFAULT_OPTIONS, type GenerateOptions } from "@/lib/passwordGenerator";
import { totpApi } from "@/lib/api";

interface PasswordFormProps {
  open: boolean;
  onClose: () => void;
  /** 返回 true 表示保存成功，表单才会关闭；失败时保留输入便于重试 */
  onSubmit: (input: CreatePasswordInput) => Promise<boolean> | boolean;
  initialData?: PasswordEntry | null;
  defaultGroupId?: number | null;
}

/** 密码表单弹窗 - 精致浮层设计 */
export default function PasswordForm({ open, onClose, onSubmit, initialData, defaultGroupId }: PasswordFormProps) {
  const { groups, ungroupedName } = useGroupStore();
  const [showPwd, setShowPwd] = useState(false);
  const [genOpen, setGenOpen] = useState(false);
  const [genOptions, setGenOptions] = useState<GenerateOptions>(DEFAULT_OPTIONS);
  const [totpInput, setTotpInput] = useState("");
  const [totpError, setTotpError] = useState("");
  const [submitting, setSubmitting] = useState(false);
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

  useEffect(() => {
    if (open) {
      setForm({
        app_name: initialData?.app_name ?? "",
        username: initialData?.username ?? "",
        password: initialData?.password ?? "",
        url: initialData?.url ?? "",
        email: initialData?.email ?? "",
        description: initialData?.description ?? "",
        group_id: initialData?.group_id ?? defaultGroupId ?? null,
        totp_secret: initialData?.totp_secret ?? null,
      });
      setShowPwd(false);
      setGenOpen(false);
      setTotpInput(initialData?.totp_secret ?? "");
      setTotpError("");
    } else {
      setForm({
        app_name: "",
        username: "",
        password: "",
        url: "",
        email: "",
        description: "",
        group_id: null,
        totp_secret: null,
      });
      setTotpInput("");
      setTotpError("");
    }
  }, [open, initialData, defaultGroupId]);

  const update = (field: string, value: string | number | null) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  // 密码强度实时计算
  const strength = useMemo(() => getPasswordStrength(form.password), [form.password]);

  // 生成器预览
  const genPreview = useMemo(() => generatePassword(genOptions), [genOptions]);

  const handleApplyGenerated = () => {
    update("password", genPreview);
    setGenOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !form.app_name || !form.username || !form.password) return;
    setSubmitting(true);
    try {
      const ok = await onSubmit(form);
      if (ok) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const isEdit = !!initialData;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="text-lg">{isEdit ? "编辑密码" : "添加密码"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* 应用名 + 分组 并排 */}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="应用名" required>
              <Input
                placeholder="如：GitHub"
                className="h-10"
                value={form.app_name}
                onChange={(e) => update("app_name", e.target.value)}
              />
            </FormField>
            <FormField label="分组">
              <Select
                value={form.group_id != null ? String(form.group_id) : "none"}
                onValueChange={(v) => update("group_id", v === "none" ? null : Number(v))}
              >
                <SelectTrigger className="h-10">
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
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="账号" required>
              <Input
                placeholder="用户名 / 邮箱"
                className="h-10"
                value={form.username}
                onChange={(e) => update("username", e.target.value)}
              />
            </FormField>

            <FormField label="密码" required>
              <div className="relative">
                <Input
                  type={showPwd ? "text" : "password"}
                  placeholder="登录密码"
                  className="h-10 pr-20"
                  value={form.password}
                  onChange={(e) => update("password", e.target.value)}
                />
                <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
                  <Popover open={genOpen} onOpenChange={setGenOpen}>
                    <PopoverTrigger asChild>
                      <button
                        type="button"
                        className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        title="生成密码"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-72" align="end">
                      <div className="space-y-3">
                        <div className="text-sm font-medium">生成密码</div>
                        <div className="break-all rounded-md bg-muted/50 p-2 font-mono text-xs leading-relaxed">
                          {genPreview}
                        </div>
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
                        <Button size="sm" className="w-full" onClick={handleApplyGenerated}>
                          使用此密码
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                  <button
                    type="button"
                    className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
                    onClick={() => setShowPwd(!showPwd)}
                  >
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              {/* 密码强度条 */}
              {form.password && strength.label && (
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${strength.color}`}
                      style={{ width: `${strength.score}%` }}
                    />
                  </div>
                  <span className={`text-xs font-medium ${strength.color.replace("bg-", "text-")}`}>
                    {strength.label}
                  </span>
                </div>
              )}
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="地址">
              <Input
                placeholder="https://..."
                className="h-10"
                value={form.url ?? ""}
                onChange={(e) => update("url", e.target.value)}
              />
            </FormField>
            <FormField label="邮箱">
              <Input
                placeholder="关联邮箱"
                className="h-10"
                value={form.email ?? ""}
                onChange={(e) => update("email", e.target.value)}
              />
            </FormField>
          </div>

          <FormField label="描述">
            <Textarea
              placeholder="备注信息"
              value={form.description ?? ""}
              onChange={(e) => update("description", e.target.value)}
              rows={2}
              className="resize-none"
            />
          </FormField>

          {/* TOTP 两步验证 */}
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-3 w-3" />
              两步验证密钥 (TOTP)
            </Label>
            <Input
              placeholder="Base32 密钥或 otpauth:// URI"
              className="h-10 font-mono text-sm"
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
            {totpError && <p className="text-xs text-destructive">{totpError}</p>}
            {totpInput && !totpError && (
              <p className="text-xs text-muted-foreground">已设置 TOTP 密钥，详情页将显示验证码</p>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button type="button" variant="ghost" onClick={onClose} className="h-10">
              取消
            </Button>
            <Button
              type="submit"
              className="gradient-primary h-10 border-0 px-6 text-white shadow-md hover:brightness-110"
              disabled={submitting || !form.app_name || !form.username || !form.password}
            >
              {submitting ? "保存中..." : isEdit ? "保存更改" : "添加"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** 表单字段包装器 */
function FormField({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-muted-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
    </div>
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
