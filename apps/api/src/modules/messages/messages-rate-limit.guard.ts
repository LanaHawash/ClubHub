import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import {
  ThrottlerGuard,
  ThrottlerRequest,
} from '@nestjs/throttler';

@Injectable()
export class MessagesRateLimitGuard extends ThrottlerGuard {
  protected async getTracker(
    req: Record<string, any>,
  ): Promise<string> {
    const accountId = req.user?.id;

    if (
      typeof accountId !== 'string' ||
      !accountId
    ) {
      throw new UnauthorizedException(
        'Authentication required.',
      );
    }

    return `messaging-account:${accountId}`;
  }

  protected async handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    const handlerName =
      requestProps.context.getHandler().name;

    const limit =
      handlerName === 'createConversation'
        ? 20
        : 30;

    return super.handleRequest({
      ...requestProps,
      limit,
      ttl: 60000,
    });
  }
}