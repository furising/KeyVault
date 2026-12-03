import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useSettingsStore } from "@/stores/settingsStore";
import { EyeOff } from "lucide-react";

interface GroupFormProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (name: string, isPrivate: boolean) => void;
  initialName?: string;
  initialPrivate?: boolean;
  hidePrivateToggle?: boolean;
  title?: string;
}

/** 分组表单弹窗 */
export default function GroupForm({
  open,
  onClose,
  onSubmit,
  initialName = "",
  initialPrivate = false,
  hidePrivateToggle = false,
  title = "新建分组",
}: GroupFormProps) {
  const [name, setName] = useState(initialName);
  const [isPrivate, setIsPrivate] = useState(initialPrivate);
  const { togglePrivateHotkey } = useSettingsStore();

  useEffect(() => {
    if (open) {
      setName(initialName);
      setIsPrivate(initialPrivate);
    }
  }, [open, initialName, initialPrivate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmit(name.trim(), isPrivate);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-[380px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            placeholder="请输入分组名称"
            className="h-10"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
          {!hidePrivateToggle && (
            <label className="flex cursor-pointer select-none items-center gap-2.5 rounded-lg bg-muted/50 px-3 py-2.5">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <div className="flex-1">
                <Label className="cursor-pointer text-sm">设为私密分组</Label>
                <p className="text-[11px] text-muted-foreground">按 {togglePrivateHotkey} 切换显示</p>
              </div>
            </label>
          )}
          {hidePrivateToggle && isPrivate && (
            <div className="flex items-center gap-2.5 rounded-lg bg-amber-500/10 px-3 py-2.5 text-amber-600 dark:text-amber-400">
              <EyeOff className="h-4 w-4 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium">私密分组</p>
                <p className="text-[11px] opacity-80">按 {togglePrivateHotkey} 切换显示</p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              取消
            </Button>
            <Button
              type="submit"
              className="gradient-primary border-0 text-white hover:brightness-110"
              disabled={!name.trim()}
            >
              确定
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
