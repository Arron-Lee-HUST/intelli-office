import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
const xml=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
@Injectable()
export class PhotoWatermarkService {
  constructor(private config:ConfigService) {}
  async save(file:Express.Multer.File,data:{employeeId:string;overtimeId:string;type:string;latitude:number;longitude:number;accuracyMeters:number;serverAt:Date}) {
    if(!file || !["image/jpeg","image/png","image/webp"].includes(file.mimetype)) throw new BadRequestException("请使用相机拍摄 JPEG、PNG 或 WebP 图片");
    const root=resolve(this.config.get<string>("UPLOAD_DIR")||"./uploads"),dir=join(root,"attendance");
    await mkdir(dir,{recursive:true});
    const normalized=await sharp(file.buffer).rotate().toBuffer({resolveWithObject:true});
    const width=normalized.info.width||1200,height=normalized.info.height||1600;
    const font=Math.max(13,Math.min(26,Math.round(width*0.022))),lineHeight=Math.round(font*1.4),padding=Math.round(font*0.8);
    const overlayHeight=Math.min(height,padding*2+lineHeight*4);
    const lines=["Intelli Office | "+data.type,"员工: "+data.employeeId+" 申请: "+data.overtimeId,"服务器时间: "+data.serverAt.toISOString(),"位置: "+data.latitude.toFixed(6)+", "+data.longitude.toFixed(6)+" (±"+Math.round(data.accuracyMeters)+"m)"];
    const svg='<svg width="'+width+'" height="'+overlayHeight+'" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#000" fill-opacity=".58"/>'+lines.map((line,i)=>'<text x="'+padding+'" y="'+(padding+font+i*lineHeight)+'" font-size="'+font+'" fill="#fff" font-family="Arial">'+xml(line)+'</text>').join("")+'</svg>';
    const id=randomUUID(),originalKey="attendance/"+id+"-original",watermarkedKey="attendance/"+id+"-watermarked.jpg";
    await writeFile(join(root,originalKey),file.buffer);
    await sharp(normalized.data).composite([{input:Buffer.from(svg),gravity:"south"}]).jpeg({quality:88}).toFile(join(root,watermarkedKey));
    return {originalPhotoKey:originalKey,watermarkedPhotoKey:watermarkedKey};
  }
  async read(key:string) {
    if(!key.startsWith("attendance/")||key.includes("..")) throw new NotFoundException("照片不存在");
    const root=resolve(this.config.get<string>("UPLOAD_DIR")||"./uploads"),target=resolve(root,key);
    if(!target.startsWith(root+sep)) throw new NotFoundException("照片不存在");
    try { return await readFile(target); } catch { throw new NotFoundException("照片不存在"); }
  }
}
