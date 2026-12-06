import { isQueued } from '../../common/http/queued-upload';
import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApiFileUpload } from '../../common/openapi/api-file-upload.decorator';
import type { ReceiptStatus } from '@finnit/database';
import type { Request, Response } from 'express';
import { JwtHttpAuthGuard } from '../../common/guards/jwt-http-auth.guard';
import { toHttpError } from '../../common/exceptions/to-http-error';
import { sendFile } from '../storage/send-file';
import {
  MAX_RECEIPT_BYTES,
  ReceiptsService,
  UploadedReceiptFile,
} from './receipts.service';

type AuthedRequest = Request & { user: { id: string } };

/**
 * Receipt photo upload and download are REST (binary). Status polling,
 * review, confirmation and discard are GraphQL (`receiptImport`, …).
 *
 *   curl -H "Authorization: Bearer $TOKEN" -F file=@ticket.jpg \
 *        https://api.<domain>/receipts            → 202 {"id","status"}
 *   curl -H "Authorization: Bearer $TOKEN" -o ticket.jpg \
 *        https://api.<domain>/receipts/<id>/file
 */
@ApiTags('Receipts')
@ApiBearerAuth('jwt')
@Controller('receipts')
@UseGuards(JwtHttpAuthGuard)
export class ReceiptsController {
  constructor(private readonly receipts: ReceiptsService) {}

  @Post()
  @HttpCode(202)
  @ApiFileUpload('Receipt photo')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_RECEIPT_BYTES } }),
  )
  async upload(
    @Req() req: AuthedRequest,
    @UploadedFile() file: UploadedReceiptFile | undefined,
  ): Promise<{ id: string; status: ReceiptStatus }> {
    if (!file) throw new BadRequestException('Missing `file` field');
    try {
      return await this.receipts.upload(req.user.id, file, {
        queued: isQueued(req),
      });
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Streams the photo to its owner; it is never exposed from S3 directly. */
  @Get(':id/file')
  async download(
    @Req() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    try {
      const { file, fileName, mimeType } = await this.receipts.openFile(
        id,
        req.user.id,
      );
      sendFile(res, file, { fileName, contentType: mimeType, inline: true });
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
