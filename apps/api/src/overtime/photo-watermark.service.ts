import { BadRequestException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
const xml=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
@Injectable()
export class PhotoWatermarkService {
  constructor(private config:ConfigService) {}
  async save(file:Express.Multer.File,data:{employeeId:string;overtimeId:string;type:string;latitude:number;longitude:number;accuracyMeters:number;serverAt:Date}) {
    if(!file || !file.mimetype.startsWith("image/")) throw new BadRequestException("请使用相机拍摄并上传图片");
    const root=this.config.get<string>("UPLOAD_DIR") || "./uploads"; const dir=join(root,"attendance"); await mkdir(dir,{recursive:true});
    const id=randomUUID(); const originalKey="attendance/"+id+"-original.jpg"; const watermarkedKey="attendance/"+id+"-watermarked.jpg";
    const lines=["Intelli Office | "+data.type,"员工: "+data.employeeId+" 申请: "+data.overtimeId,"服务器时间: "+data.serverAt.toISOString(),"位置: "+data.latitude.toFixed(6)+", "+data.longitude.toFixed(6)+" (±"+Math.round(data.accuracyMeters)+"m)"];
    const svg='<svg width="1200" height="180" xmlns="http://www.w3.org/2000/svg"><rect width="1200" height="180" fill="#000" fill-opacity=".58"/>'+lines.map((line,i)=>'<text x="24" y="'+(38+i*40)+'" font-size="25" fill="#fff" font-family="Arial">'+xml(line)+'</text>').join("")+'</svg>';
    await writeFile(join(root,originalKey),file.buffer);
    await sharp(file.buffer).rotate().composite([{input:Buffer.from(svg),gravity:"south"}]).jpeg({quality:88}).toFile(join(root,watermarkedKey));
    return {originalPhotoKey:originalKey,watermarkedPhotoKey:watermarkedKey};
  }
}
