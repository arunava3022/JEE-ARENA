// Device file providers can omit a MIME type or return application/octet-stream.
export async function checkPDF(file){
 if(!file.size)throw Error('This file is empty. Choose a downloaded PDF.')
 let header
 try{header=await file.slice(0,1024).text()}
 catch{throw Error('Cannot read this file. Save it to Downloads and try again.')}
 if(!header.includes('%PDF-'))throw Error('Choose a PDF document. Renaming another file to .pdf won’t convert it.')
 return file
}
