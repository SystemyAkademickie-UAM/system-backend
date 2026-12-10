import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { GroupTemplateFavoriteEntity } from '../../database/entities/group-template-favorite.entity';
import { GroupTemplateEntity } from '../../database/entities/group-template.entity';
import {
  ImportGroupTemplateDuplicateStrategy,
  ImportGroupTemplateVisibilityMode,
} from '../dto/group-templates-json.dto';
import { GroupTemplatesCrudService } from './group-templates-crud-service';
import {
  GROUP_TEMPLATE_JSON_FORMAT,
  GROUP_TEMPLATE_JSON_FORMAT_VERSION,
} from './group-templates-json.validator';

describe('GroupTemplatesCrudService', () => {
  let service: GroupTemplatesCrudService;
  let repo: Repository<GroupTemplateEntity>;
  let favoritesRepo: Repository<GroupTemplateFavoriteEntity>;

  let mockQueryBuilder: any;
  let mockFavoritesQueryBuilder: any;
  let mockAccountQueryBuilder: any;

  beforeEach(async () => {
    mockQueryBuilder = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
      getManyAndCount: jest.fn(),
    };

    mockFavoritesQueryBuilder = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
    };

    mockAccountQueryBuilder = {
      createQueryBuilder: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GroupTemplatesCrudService,
        {
          provide: getRepositoryToken(GroupTemplateEntity),
          useValue: {
            createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
            findOne: jest.fn(),
            find: jest.fn().mockResolvedValue([]),
            save: jest.fn().mockImplementation((entity: any) => Promise.resolve(entity)),
            delete: jest.fn().mockResolvedValue({ affected: 1 }),
            create: jest.fn().mockImplementation((entity: any) => entity),
            manager: {
              getRepository: jest.fn().mockReturnValue(mockAccountQueryBuilder),
              transaction: jest.fn(),
            },
          },
        },
        {
          provide: getRepositoryToken(GroupTemplateFavoriteEntity),
          useValue: {
            createQueryBuilder: jest.fn().mockReturnValue(mockFavoritesQueryBuilder),
            findOne: jest.fn(),
            save: jest.fn().mockResolvedValue(undefined),
            delete: jest.fn().mockResolvedValue({ affected: 1 }),
            create: jest.fn().mockImplementation((entity: any) => entity),
          },
        },
      ],
    }).compile();

    service = module.get<GroupTemplatesCrudService>(GroupTemplatesCrudService);
    repo = module.get<Repository<GroupTemplateEntity>>(getRepositoryToken(GroupTemplateEntity));
    favoritesRepo = module.get<Repository<GroupTemplateFavoriteEntity>>(
      getRepositoryToken(GroupTemplateFavoriteEntity),
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getTemplates', () => {
    it('should query correctly for my scope', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);
      await service.getTemplates(5, 'my', 10, 0);

      expect(mockQueryBuilder.where).toHaveBeenCalledWith('t.creator_account_id = :accountId', { accountId: 5 });
      expect(mockQueryBuilder.take).toHaveBeenCalledWith(10);
      expect(mockQueryBuilder.skip).toHaveBeenCalledWith(0);
    });

    it('should query correctly for public scope', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([
        [{ id: 1, name: 'T1', createdAt: new Date('2026-11-20T10:00:00.000Z'), publishedAt: new Date('2026-11-21T10:00:00.000Z'), creatorAccountId: 2 }],
        1,
      ]);
      mockAccountQueryBuilder.getRawMany.mockResolvedValue([
        { accountId: 2, nickname: 'Mentor', name: 'Jan', surname: 'Kowalski', showNickname: true },
      ]);
      const result = await service.getTemplates(5, 'public', 20, 5);

      expect(mockQueryBuilder.where).toHaveBeenCalledWith('t.is_public = :isPublic', { isPublic: true });
      expect(mockQueryBuilder.take).toHaveBeenCalledWith(20);
      expect(mockQueryBuilder.skip).toHaveBeenCalledWith(5);
      expect(result.total).toBe(1);
      expect(result.items.length).toBe(1);
      expect(result.items[0].isOwn).toBe(false);
      expect(result.items[0].publishedAt).toBe('2026-11-21T10:00:00.000Z');
      expect(result.items[0].creatorNickname).toBe('Mentor');
      expect(result.items[0].creatorDisplayName).toBe('Mentor (Jan Kowalski)');
      expect(result.items[0].creatorLegalName).toBe('Jan Kowalski');
      expect(result.limit).toBe(20);
      expect(result.offset).toBe(5);
    });

    it('should mark own templates and favorites for public scope', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([
        [{ id: 1, name: 'T1', createdAt: new Date(), description: null, isPublic: true, creatorAccountId: 5, baseGroupId: null }],
        1,
      ]);
      mockFavoritesQueryBuilder.getRawMany.mockResolvedValue([{ templateId: 1 }]);
      mockAccountQueryBuilder.getRawMany.mockResolvedValue([
        { accountId: 5, nickname: 'Ja', name: 'Anna', surname: 'Nowak', showNickname: true },
      ]);

      const result = await service.getTemplates(5, 'public', 20, 0);

      expect(mockQueryBuilder.leftJoin).not.toHaveBeenCalled();
      expect(result.items[0].isFavorite).toBe(true);
      expect(result.items[0].isOwn).toBe(true);
      expect(result.items[0].creatorNickname).toBe('Ja');
    });

    it('should filter to favorites only for public scope', async () => {
      mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

      await service.getTemplates(5, 'public', 20, 0, true);

      expect(mockQueryBuilder.where).toHaveBeenCalledWith('t.is_public = :isPublic', { isPublic: true });
      expect(mockQueryBuilder.andWhere).toHaveBeenCalled();
      expect(mockQueryBuilder.innerJoin).not.toHaveBeenCalled();
    });
  });

  describe('getTemplateDetails', () => {
    it('should return template if public', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, isPublic: true, creatorAccountId: 10 } as any);
      const res = await service.getTemplateDetails(1, 5);
      expect(res.id).toBe(1);
    });

    it('should return template if private but caller is creator', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, isPublic: false, creatorAccountId: 5 } as any);
      const res = await service.getTemplateDetails(1, 5);
      expect(res.id).toBe(1);
    });

    it('should throw ForbiddenException if private and not creator', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, isPublic: false, creatorAccountId: 10 } as any);
      await expect(service.getTemplateDetails(1, 5)).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException if not exists', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue(null);
      await expect(service.getTemplateDetails(1, 5)).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateTemplate', () => {
    it('should throw ForbiddenException if not creator', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, creatorAccountId: 10 } as any);
      await expect(service.updateTemplate(1, 5, { name: 'A' })).rejects.toThrow(ForbiddenException);
    });

    it('should save updates if creator and set publishedAt when publishing', async () => {
      const template = { id: 1, name: 'Old', isPublic: false, publishedAt: null, creatorAccountId: 5 } as any;
      jest.spyOn(repo, 'findOne').mockResolvedValue(template);
      const saveSpy = jest.spyOn(repo, 'save');

      const res = await service.updateTemplate(1, 5, { name: 'New', isPublic: true });
      expect(res.name).toBe('New');
      expect(res.isPublic).toBe(true);
      expect(res.publishedAt).toBeInstanceOf(Date);
      expect(saveSpy).toHaveBeenCalledWith(template);
    });

    it('should clear publishedAt when unpublishing', async () => {
      const template = { id: 1, name: 'Old', isPublic: true, publishedAt: new Date(), creatorAccountId: 5 } as any;
      jest.spyOn(repo, 'findOne').mockResolvedValue(template);

      const res = await service.updateTemplate(1, 5, { isPublic: false });
      expect(res.isPublic).toBe(false);
      expect(res.publishedAt).toBeNull();
    });
  });

  describe('deleteTemplate', () => {
    it('should throw ForbiddenException if not creator', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, creatorAccountId: 10 } as any);
      await expect(service.deleteTemplate(1, 5)).rejects.toThrow(ForbiddenException);
    });

    it('should delete if creator', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, creatorAccountId: 5 } as any);
      const deleteSpy = jest.spyOn(repo, 'delete');

      await service.deleteTemplate(1, 5);
      expect(deleteSpy).toHaveBeenCalledWith(1);
    });
  });

  describe('setTemplateFavorite', () => {
    it('should throw NotFoundException when template missing', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue(null);
      await expect(service.setTemplateFavorite(1, 5, true)).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException for private template', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, isPublic: false } as any);
      await expect(service.setTemplateFavorite(1, 5, true)).rejects.toThrow(ForbiddenException);
    });

    it('should save favorite for public template', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, isPublic: true } as any);
      jest.spyOn(favoritesRepo, 'findOne').mockResolvedValue(null);
      const saveSpy = jest.spyOn(favoritesRepo, 'save');

      await service.setTemplateFavorite(1, 5, true);

      expect(saveSpy).toHaveBeenCalled();
    });

    it('should delete favorite when unset', async () => {
      jest.spyOn(repo, 'findOne').mockResolvedValue({ id: 1, isPublic: true } as any);
      const deleteSpy = jest.spyOn(favoritesRepo, 'delete');

      await service.setTemplateFavorite(1, 5, false);

      expect(deleteSpy).toHaveBeenCalledWith({ accountId: 5, templateId: 1 });
    });
  });

  describe('exportTemplatesAsJson', () => {
    const sampleData = {
      group: {
        name: 'Baza',
        subjectName: 'Przedmiot',
        imageRef: null,
        description: null,
        currency: 'Monety',
        currencyEmoji: null,
        lives: 3,
        startingLives: 3,
        livesIcon: null,
      },
      badges: [],
      ranks: [],
      itemCategories: [],
      items: [],
      posts: [],
      stages: [],
    };

    it('exports public templates (with optional favoritesOnly filter) without account IDs', async () => {
      mockQueryBuilder.getMany.mockResolvedValue([
        {
          id: 1,
          name: 'Publiczny',
          description: 'Opis',
          isPublic: true,
          creatorAccountId: 99,
          baseGroupId: 50,
          data: sampleData,
        },
      ]);

      const payload = await service.exportTemplatesAsJson(5, {
        scope: 'public',
        favoritesOnly: true,
      });

      expect(payload.format).toBe(GROUP_TEMPLATE_JSON_FORMAT);
      expect(payload.formatVersion).toBe(GROUP_TEMPLATE_JSON_FORMAT_VERSION);
      expect(payload.scope).toBe('public');
      expect(payload.count).toBe(1);
      expect(payload.templates[0]).toEqual({
        name: 'Publiczny',
        description: 'Opis',
        isPublic: true,
        data: sampleData,
      });
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('group_template_favorites'),
        { accountId: 5 },
      );
    });

    it('exports lecturer own templates when scope=my', async () => {
      jest.spyOn(repo, 'find').mockResolvedValue([
        {
          id: 2,
          name: 'Moj szablon',
          description: null,
          isPublic: false,
          creatorAccountId: 5,
          baseGroupId: 12,
          data: sampleData,
        } as unknown as GroupTemplateEntity,
      ]);

      const payload = await service.exportTemplatesAsJson(5, { scope: 'my' });
      expect(payload.scope).toBe('my');
      expect(payload.count).toBe(1);
      expect(payload.templates[0].name).toBe('Moj szablon');
    });

    it('throws ForbiddenException when exporting another lecturer private template by id', async () => {
      jest.spyOn(repo, 'find').mockResolvedValue([
        {
          id: 3,
          name: 'Cudzy prywatny',
          isPublic: false,
          creatorAccountId: 44,
          data: sampleData,
        } as unknown as GroupTemplateEntity,
      ]);

      await expect(service.exportTemplatesAsJson(5, { scope: 'public', ids: [3] })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws NotFoundException when requested ids do not match any template', async () => {
      jest.spyOn(repo, 'find').mockResolvedValue([]);

      await expect(service.exportTemplatesAsJson(5, { scope: 'public', ids: [999] })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('importTemplatesFromJson', () => {
    const validData = {
      group: {
        name: 'Kurs B',
        subjectName: null,
        imageRef: null,
        description: null,
        currency: null,
        currencyEmoji: null,
        lives: null,
        startingLives: null,
        livesIcon: null,
      },
      badges: [],
      ranks: [],
      itemCategories: [],
      items: [],
      posts: [],
      stages: [],
    };

    it('rejects unsupported format or formatVersion', async () => {
      await expect(
        service.importTemplatesFromJson(5, {
          format: 'other-format',
          templates: [{ name: 'A', data: validData }],
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.importTemplatesFromJson(5, {
          format: GROUP_TEMPLATE_JSON_FORMAT,
          formatVersion: 99,
          templates: [{ name: 'A', data: validData }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('renames duplicates and applies visibilityMode transactionally', async () => {
      let nextId = 10;
      const mockManager = {
        find: jest.fn().mockResolvedValue([{ name: 'Szablon 1' }]),
        create: jest.fn().mockImplementation((_entity, obj) => obj),
        save: jest.fn().mockImplementation(async (_entity, obj) => ({ ...obj, id: ++nextId })),
      };
      (repo.manager.transaction as jest.Mock).mockImplementation(async (cb: any) => cb(mockManager));

      const result = await service.importTemplatesFromJson(5, {
        format: GROUP_TEMPLATE_JSON_FORMAT,
        formatVersion: GROUP_TEMPLATE_JSON_FORMAT_VERSION,
        visibilityMode: ImportGroupTemplateVisibilityMode.PRESERVE,
        duplicateStrategy: ImportGroupTemplateDuplicateStrategy.RENAME,
        templates: [
          { name: 'Szablon 1', description: 'D1', isPublic: true, data: validData },
          { name: 'Szablon 2', description: null, isPublic: false, data: validData },
        ],
      });

      expect(result.importedCount).toBe(2);
      expect(result.skippedCount).toBe(0);
      expect(result.imported).toEqual([
        { id: 11, name: 'Szablon 1 (import)', isPublic: true },
        { id: 12, name: 'Szablon 2', isPublic: false },
      ]);
    });

    it('skips duplicate template names when duplicateStrategy is skip and forces private by default', async () => {
      let nextId = 20;
      const mockManager = {
        find: jest.fn().mockResolvedValue([{ name: 'Istniejacy' }]),
        create: jest.fn().mockImplementation((_entity, obj) => obj),
        save: jest.fn().mockImplementation(async (_entity, obj) => ({ ...obj, id: ++nextId })),
      };
      (repo.manager.transaction as jest.Mock).mockImplementation(async (cb: any) => cb(mockManager));

      const result = await service.importTemplatesFromJson(5, {
        duplicateStrategy: ImportGroupTemplateDuplicateStrategy.SKIP,
        visibilityMode: ImportGroupTemplateVisibilityMode.PRIVATE,
        templates: [
          { name: 'Istniejacy', isPublic: true, data: validData },
          { name: 'Nowy', isPublic: true, data: validData },
        ],
      });

      expect(result.importedCount).toBe(1);
      expect(result.skippedCount).toBe(1);
      expect(result.skipped).toEqual([{ name: 'Istniejacy', reason: 'duplicate' }]);
      expect(result.imported).toEqual([{ id: 21, name: 'Nowy', isPublic: false }]);
    });
  });
});
