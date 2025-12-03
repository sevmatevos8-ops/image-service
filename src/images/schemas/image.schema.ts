import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ImageDocument = HydratedDocument<Image>;

@Schema({ timestamps: true })
export class Image {
  @Prop({ required: true, unique: true, index: true })
  filename: string;

  @Prop({ required: true })
  description: string;

  @Prop({ required: true, type: [Number] })
  embedding: number[];

  @Prop({ default: Date.now })
  createdAt: Date;
}

export const ImageSchema = SchemaFactory.createForClass(Image);
