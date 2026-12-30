import { Component, type ReactNode } from "react";

/** 画面の不具合で真っ白になるのを防ぎ、内容と戻る方法を示す。 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? "unknown error" };
  }

  render() {
    if (this.state.error === null) return this.props.children;
    // 表示言語を読み込む前にも起こりうるため、両方の言語で出す。
    return (
      <div
        role="alert"
        className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center"
      >
        <p className="text-base font-semibold">
          画面の表示中に問題が起きました / Something went wrong
        </p>
        <p className="max-w-xl text-xs break-all text-text-2 select-text">
          {String(this.state.error)}
        </p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          読み込み直す / Reload
        </button>
      </div>
    );
  }
}
