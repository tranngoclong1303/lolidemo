import type { z } from 'zod';
import { adminCommands } from './admin';
import { catalogCommands } from './catalog';
import type { Command } from './core';
import { rentalCommands } from './rental';
import { salesCommands } from './sales';

/** Toàn bộ thao tác ghi của app. Trình duyệt chỉ gửi tên lệnh và tham số; file này chỉ được chạy ở server. */
export const commands = { ...rentalCommands, ...salesCommands, ...catalogCommands, ...adminCommands };
export type Commands = typeof commands;
export type CommandName = keyof Commands;
export type CommandInput<K extends CommandName> = z.input<Commands[K]['input']>;
export type CommandResult<K extends CommandName> = ReturnType<Commands[K]['run']>;
export function getCommand(name: string): Command | undefined {
  return Object.hasOwn(commands, name) ? (commands[name as CommandName] as unknown as Command) : undefined;
}
