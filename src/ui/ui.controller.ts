import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import * as path from 'path';
import * as fs from 'fs';

@Controller()
export class UiController {
  @Get()
  serveUI(@Res() res: Response): void {
    let filePath = path.join(__dirname, 'templates', 'index.html');

    if (!fs.existsSync(filePath)) {
      filePath = path.join(
        process.cwd(),
        'src',
        'ui',
        'templates',
        'index.html',
      );
    }

    res.sendFile(filePath);
  }
}
