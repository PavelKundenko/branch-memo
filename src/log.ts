import * as vscode from 'vscode';

export class Logger implements vscode.Disposable {
  private readonly channel = vscode.window.createOutputChannel('Branch Memo');

  constructor(private readonly isEnabled: () => boolean) {}

  info(message: string): void {
    this.write('INFO', message);
  }

  warn(message: string): void {
    this.write('WARN', message);
  }

  error(message: string): void {
    this.write('ERROR', message);
  }

  dispose(): void {
    this.channel.dispose();
  }

  private write(level: string, message: string): void {
    if (!this.isEnabled()) {
      return;
    }

    const timestamp = new Date().toISOString();
    this.channel.appendLine(`[${timestamp}] [${level}] ${message}`);
  }
}
