import { randomUUID } from 'node:crypto';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  ConversationQueryDto,
  MessageQueryDto,
  SendMessageDto,
  MarkConversationReadDto,
} from '../src/modules/messages/dto/messages.dto';

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});
const student = { side: 'STUDENT' };
const message = { ...student, clientMessageId: randomUUID(), body: 'Hello' };
describe('Messaging DTOs', () => {
  it.each(['', '  ', '\r\n\t', 'a'.repeat(4001), null, 12])(
    'rejects empty, malformed or oversized body %#',
    async (body) => {
      await expect(
        pipe.transform(
          { ...message, body },
          { type: 'body', metatype: SendMessageDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
  it.each([
    {},
    { side: 'ADMIN' },
    { side: '' },
    { side: 'student' },
    { ...student, limit: 0 },
    { ...student, page: 1000001 },
    { ...student, limit: 101 },
    { ...student, page: '1.2' },
    { ...student, clubId: 'bad' },
    { ...student, studentAccountId: randomUUID() },
  ])('rejects invalid query %#', async (query) => {
    await expect(
      pipe.transform(query, { type: 'query', metatype: ConversationQueryDto }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it.each(['-1', '1.0', '01', '1e2', '0x10', '12345678901234567890', 1, null])(
    'rejects malformed cursor %#',
    async (throughSequence) => {
      await expect(
        pipe.transform(
          { ...student, throughSequence },
          { type: 'body', metatype: MarkConversationReadDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
  it('accepts 4000 characters and preserves Arabic and multiline markup as text', async () => {
    const body = 'مرحبا\n<strong>plain</strong>'.padEnd(4000, 'x');
    expect(
      await pipe.transform(
        { ...message, body },
        { type: 'body', metatype: SendMessageDto },
      ),
    ).toEqual({ ...message, body });
  });
  it('transforms page limits without converting bigint cursor strings', async () => {
    expect(
      await pipe.transform(
        { ...student, beforeSequence: '9007199254740993', limit: '100' },
        { type: 'query', metatype: MessageQueryDto },
      ),
    ).toMatchObject({ beforeSequence: '9007199254740993', limit: 100 });
  });
});
