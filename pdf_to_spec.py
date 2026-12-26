"""Optional local helper. Python 3.10+ and pypdf are required. No OCR."""
from argparse import ArgumentParser
from pathlib import Path
from pypdf import PdfReader

def main():
    parser = ArgumentParser(description="Extract selectable text from a trusted specification PDF into a new text file.")
    parser.add_argument("source",type=Path)
    parser.add_argument("destination",type=Path)
    args=parser.parse_args()
    if args.destination.suffix.lower() not in {".txt",".spec"}:
        parser.error("Use a new .txt or .spec destination.")
    pdf=PdfReader(args.source)
    if pdf.is_encrypted:
        parser.error("Supply an authorized, unlocked text export.")
    text="\n\n".join("[Page %d]\n%s" % (n,page.extract_text() or "") for n,page in enumerate(pdf.pages,1))
    with args.destination.open("x",encoding="utf-8") as output:
        output.write(text)
    print("Review the extracted values before adding the file. Tables and symbols can lose formatting.")

if __name__=="__main__":
    main()
