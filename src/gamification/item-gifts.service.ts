import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource, IsNull, Repository } from 'typeorm';

import { GroupAccessPolicy } from '../auth/access/group-access-policy.service';
import { SessionService } from '../auth/session/session.service';
import { BacklogService } from '../backlog/backlog-service';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import { AccountEntity } from '../database/entities/account.entity';
import { EarnedItemEntity } from '../database/entities/earned-item.entity';
import { EnrollmentEntity } from '../database/entities/enrollment.entity';
import { ItemGiftEntity } from '../database/entities/item-gift.entity';
import { ItemEntity } from '../database/entities/item.entity';
import { UserEntity } from '../database/entities/user.entity';
import { GroupStatisticsCacheService } from '../groups/statistics/group-statistics-cache.service';
import type { CreateItemGiftDto } from './dto/item-gift.dto';

export interface PendingItemGiftResponse {
  id: number;
  groupId: number;
  itemId: number;
  itemName: string;
  itemImageRef: string | null;
  itemDescription: string | null;
  isExtraLife: boolean;
  quantity: number;
  message: string | null;
  senderDisplayName: string;
  createdAt: string;
}

export interface SentItemGiftResponse {
  id: number;
  groupId: number;
  itemId: number;
  itemName: string;
  quantity: number;
  message: string | null;
  recipientAccountId: number;
  recipientDisplayName: string;
  createdAt: string;
  claimedAt: string | null;
}

export interface ClaimItemGiftResponse {
  giftId: number;
  itemId: number;
  itemName: string;
  quantityAdded: number;
  ownedQuantity: number;
  claimedAt: string;
}

function formatPersonLabel(user?: Pick<UserEntity, 'name' | 'surname' | 'nickname'> | null): string {
  if (!user) {
    return 'Osoba prowadząca';
  }
  const fullName = [user.name, user.surname].filter(Boolean).join(' ').trim();
  if (fullName) {
    return fullName;
  }
  if (user.nickname?.trim()) {
    return user.nickname.trim();
  }
  return 'Osoba prowadząca';
}

@Injectable()
export class ItemGiftsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ItemGiftEntity)
    private readonly itemGiftRepository: Repository<ItemGiftEntity>,
    @InjectRepository(ItemEntity)
    private readonly itemRepository: Repository<ItemEntity>,
    @InjectRepository(EnrollmentEntity)
    private readonly enrollmentRepository: Repository<EnrollmentEntity>,
    @InjectRepository(AccountEntity)
    private readonly accountRepository: Repository<AccountEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepository: Repository<UserEntity>,
    private readonly sessionService: SessionService,
    private readonly groupAccessPolicy: GroupAccessPolicy,
    private readonly backlogService: BacklogService,
    @Optional() private readonly groupStatisticsCache?: GroupStatisticsCacheService,
  ) {}

  async sendGift(
    req: Request,
    internalGroupId: number,
    dto: CreateItemGiftDto,
  ): Promise<SentItemGiftResponse> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      throw new UnauthorizedException('Unauthorized');
    }
    const senderAccountId = await this.groupAccessPolicy.assertCanManageGroup(subject, internalGroupId);

    const item = await this.itemRepository.findOne({
      where: { id: dto.itemId, groupId: internalGroupId },
    });
    if (!item) {
      throw new NotFoundException('Item not found in this group');
    }

    const enrollment = await this.enrollmentRepository.findOne({
      where: { groupId: internalGroupId, studentAccountId: dto.studentAccountId },
    });
    if (!enrollment) {
      throw new NotFoundException('Student is not enrolled in this group');
    }

    const quantity = dto.quantity ?? 1;
    const message = dto.message ?? null;

    const saved = await this.itemGiftRepository.save(
      this.itemGiftRepository.create({
        groupId: internalGroupId,
        enrollmentId: enrollment.id,
        itemId: item.id,
        senderAccountId,
        quantity,
        message,
        itemNameSnapshot: item.name,
        itemImageRefSnapshot: item.imageRef ?? null,
        claimedAt: null,
      }),
    );

    await this.backlogService.logEvent(
      internalGroupId,
      dto.studentAccountId,
      'ITEM_GIFTED',
      {
        giftId: saved.id,
        itemId: item.id,
        itemName: item.name,
        quantity,
        hasMessage: Boolean(message),
      },
    );

    const recipientUser = await this.loadUserForAccount(dto.studentAccountId);

    return {
      id: saved.id,
      groupId: internalGroupId + GROUP_RESPONSE_GROUP_ID_OFFSET,
      itemId: saved.itemId,
      itemName: saved.itemNameSnapshot,
      quantity: saved.quantity,
      message: saved.message,
      recipientAccountId: dto.studentAccountId,
      recipientDisplayName: formatPersonLabel(recipientUser),
      createdAt: saved.createdAt.toISOString(),
      claimedAt: null,
    };
  }

  async listPendingGifts(
    req: Request,
    internalGroupId: number,
  ): Promise<{ gifts: PendingItemGiftResponse[] }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      throw new UnauthorizedException('Unauthorized');
    }

    const studentAccountId = await this.groupAccessPolicy.studentAccountId(subject);
    if (!studentAccountId) {
      return { gifts: [] };
    }

    const enrollment = await this.enrollmentRepository.findOne({
      where: { groupId: internalGroupId, studentAccountId },
    });
    if (!enrollment) {
      return { gifts: [] };
    }

    const pending = await this.itemGiftRepository.find({
      where: {
        groupId: internalGroupId,
        enrollmentId: enrollment.id,
        claimedAt: IsNull(),
      },
      order: { createdAt: 'ASC', id: 'ASC' },
    });

    if (pending.length === 0) {
      return { gifts: [] };
    }

    const gifts = await Promise.all(
      pending.map(async (gift) => {
        const [item, senderUser] = await Promise.all([
          this.itemRepository.findOne({ where: { id: gift.itemId } }),
          gift.senderAccountId != null ? this.loadUserForAccount(gift.senderAccountId) : Promise.resolve(null),
        ]);
        const description =
          item?.storyDescription?.trim() || item?.educationalDescription?.trim() || null;

        return {
          id: gift.id,
          groupId: internalGroupId + GROUP_RESPONSE_GROUP_ID_OFFSET,
          itemId: gift.itemId,
          itemName: gift.itemNameSnapshot,
          itemImageRef: gift.itemImageRefSnapshot ?? item?.imageRef ?? null,
          itemDescription: description,
          isExtraLife: Boolean(item?.isExtraLife),
          quantity: gift.quantity,
          message: gift.message,
          senderDisplayName: formatPersonLabel(senderUser),
          createdAt: gift.createdAt.toISOString(),
        };
      }),
    );

    return { gifts };
  }

  async claimGift(
    req: Request,
    internalGroupId: number,
    giftId: number,
  ): Promise<ClaimItemGiftResponse> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      throw new UnauthorizedException('Unauthorized');
    }

    const studentAccountId = await this.groupAccessPolicy.studentAccountId(subject);
    if (!studentAccountId) {
      throw new ForbiddenException('Only enrolled students can claim gifts');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const enrollment = await manager.findOne(EnrollmentEntity, {
        where: { groupId: internalGroupId, studentAccountId },
      });
      if (!enrollment) {
        throw new ForbiddenException('Student is not enrolled in this group');
      }

      const gift = await manager.findOne(ItemGiftEntity, {
        where: { id: giftId, groupId: internalGroupId, enrollmentId: enrollment.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!gift) {
        throw new NotFoundException('Gift not found');
      }
      if (gift.claimedAt !== null) {
        throw new ConflictException('Gift has already been claimed');
      }

      const claimedAt = new Date();
      gift.claimedAt = claimedAt;
      await manager.save(ItemGiftEntity, gift);

      let earned = await manager.findOne(EarnedItemEntity, {
        where: { enrollmentId: enrollment.id, itemId: gift.itemId },
        lock: { mode: 'pessimistic_write' },
      });
      if (earned) {
        earned.quantity += gift.quantity;
        earned = await manager.save(EarnedItemEntity, earned);
      } else {
        earned = await manager.save(
          EarnedItemEntity,
          manager.create(EarnedItemEntity, {
            enrollmentId: enrollment.id,
            itemId: gift.itemId,
            quantity: gift.quantity,
          }),
        );
      }

      await this.backlogService.logEvent(
        internalGroupId,
        studentAccountId,
        'LECTURER_ITEM_GIFT_CLAIMED',
        {
          giftId: gift.id,
          itemId: gift.itemId,
          itemName: gift.itemNameSnapshot,
          quantity: gift.quantity,
        },
        manager,
      );

      return {
        giftId: gift.id,
        itemId: gift.itemId,
        itemName: gift.itemNameSnapshot,
        quantityAdded: gift.quantity,
        ownedQuantity: earned.quantity,
        claimedAt: claimedAt.toISOString(),
      };
    });

    this.groupStatisticsCache?.invalidateGroup(internalGroupId);
    return result;
  }

  async listSentGifts(
    req: Request,
    internalGroupId: number,
  ): Promise<{ gifts: SentItemGiftResponse[] }> {
    const subject = await this.sessionService.resolveSubjectFromRequest(req);
    if (!subject) {
      throw new UnauthorizedException('Unauthorized');
    }
    await this.groupAccessPolicy.assertCanManageGroup(subject, internalGroupId);

    const rows = await this.itemGiftRepository.find({
      where: { groupId: internalGroupId },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: 100,
    });

    const gifts = await Promise.all(
      rows.map(async (gift) => {
        const enrollment = await this.enrollmentRepository.findOne({
          where: { id: gift.enrollmentId },
          select: ['id', 'studentAccountId'],
        });
        const recipientAccountId = enrollment?.studentAccountId ?? 0;
        const recipientUser =
          recipientAccountId > 0 ? await this.loadUserForAccount(recipientAccountId) : null;

        return {
          id: gift.id,
          groupId: internalGroupId + GROUP_RESPONSE_GROUP_ID_OFFSET,
          itemId: gift.itemId,
          itemName: gift.itemNameSnapshot,
          quantity: gift.quantity,
          message: gift.message,
          recipientAccountId,
          recipientDisplayName: formatPersonLabel(recipientUser),
          createdAt: gift.createdAt.toISOString(),
          claimedAt: gift.claimedAt ? gift.claimedAt.toISOString() : null,
        };
      }),
    );

    return { gifts };
  }

  private async loadUserForAccount(accountId: number): Promise<UserEntity | null> {
    const account = await this.accountRepository.findOne({
      where: { id: accountId },
      select: ['id', 'userId'],
    });
    if (!account) {
      return null;
    }
    return this.userRepository.findOne({
      where: { id: account.userId },
      select: ['id', 'name', 'surname', 'nickname'],
    });
  }
}
