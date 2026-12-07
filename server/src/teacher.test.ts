import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTeacherName, teacherUsernames } from './teacher.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('teacherUsernames', () => {
  it('is empty when nothing is configured', () => {
    vi.stubEnv('TEACHER_USERNAMES', '');
    expect(teacherUsernames()).toEqual([]);
  });

  it('splits, trims and lowercases the list', () => {
    vi.stubEnv('TEACHER_USERNAMES', ' Alice , bob ,,');
    expect(teacherUsernames()).toEqual(['alice', 'bob']);
  });

  it('treats a missing variable as closed', () => {
    vi.stubEnv('TEACHER_USERNAMES', '');
    expect(isTeacherName('alice')).toBe(false);
  });
});

describe('isTeacherName', () => {
  it('matches case-insensitively', () => {
    vi.stubEnv('TEACHER_USERNAMES', 'Alice');
    expect(isTeacherName('alice')).toBe(true);
    expect(isTeacherName('ALICE')).toBe(true);
  });

  it('rejects everyone else', () => {
    vi.stubEnv('TEACHER_USERNAMES', 'alice');
    expect(isTeacherName('tester')).toBe(false);
    expect(isTeacherName('alice2')).toBe(false);
  });
});
