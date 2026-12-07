# ReFuture Summit 2027 – switching on live registration

The website's forms send each registration to a Google Sheet through a small
Google Apps Script (`Code.gs`). The script saves the entry, creates an ID and emails it:

| Form | Email contains | ID looks like |
|---|---|---|
| Delegate, Visitor | Registration ID **and QR code for entry** | RF27-DEL-0012-K7Q |
| TOP 12, Reels and films, Startup pitch, Idea, Cultural, MUN, Pre-summit | Submission code | RF27-T12-0004-M2X |
| Expo stall | Application code | RF27-EXP-0009-P8C |

The last three characters are random, so IDs cannot be guessed.

## Before you start: pick the sending account

Emails go out from the Google account that sets up the script. Google limits how many
people it can email in a day:

- a personal Gmail account such as communications.refuture@gmail.com: **100 a day**
- a Google Workspace account, for example a startuptn.in account: **1,500 a day**

With 500–600 delegates expected, a Workspace account is safer. Whichever you use, replies
still go to communications.refuture@gmail.com. If the daily limit is reached, the entry is
still saved, marked "Pending", and the email goes out automatically within the next hours.

## Steps (about 10 minutes)

1. Sign in to Google with the sending account. Create a new Google Sheet named
   **ReFuture 2027 Registrations**.
2. In the Sheet, open **Extensions → Apps Script**. Delete the sample code, paste all of
   `Code.gs`, and click **Save**.
3. In the function list at the top, choose **setup** and click **Run**. Google asks for
   permission: click **Review permissions**, choose the account, then **Advanced → Go to
   project (unsafe) → Allow**. (It says "unsafe" only because the script is your own and not
   published by Google.) The Sheet now has one tab per form plus a **Check-in** tab.
4. Choose **testEmail** and click **Run**. Two test emails arrive in your inbox: an entry pass
   with a QR code and a submission code.
5. Click **Deploy → New deployment**. Click the gear icon, choose **Web app**, and set
   - Execute as: **Me**
   - Who has access: **Anyone**

   Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
6. In the website's `index.html`, find this line near the bottom:

   `const REG_ENDPOINT='';`

   Paste the URL between the quotes, for example
   `const REG_ENDPOINT='https://script.google.com/macros/s/AKfy.../exec';`
7. Upload the changed `index.html` to the **resummit** repository on GitHub
   (Add file → Upload files → Commit changes). Vercel publishes it within a minute.
8. Register yourself on the website as a test, check the email, then delete the test row
   from the Sheet.

## Direct links to each form

Use these on posters, WhatsApp and bit.ly links:

- TOP 12 Call for Innovations: `https://resummit-three.vercel.app/#register-top12`
- Reels and Short Film Competition: `https://resummit-three.vercel.app/#register-film`
- Delegate: `#register-delegate` · Visitor: `#register-visitor` · Startup pitch: `#register-pitch`
- Idea presentation: `#register-idea` · Cultural: `#register-culture` · MUN: `#register-mun`
- Expo stall: `#register-expo` · Pre-summit activities: `#register-pre`

The posters' link bit.ly/top12res can be pointed at the TOP 12 link above.

## Check-in at the venue

Open the Sheet on a laptop at the registration desk and go to the **Check-in** tab.
Click cell A2 and scan the QR code with a USB or Bluetooth barcode scanner (it types the ID),
or type the ID. Column B shows **OK**, **ALREADY CHECKED IN** (with the time) or **NOT FOUND**,
and the person's row is stamped in its "Checked in" column. Move down one row for the next guest.

## Changing the script later

After editing `Code.gs`, use **Deploy → Manage deployments → Edit (pencil) → Version: New
version → Deploy**. The URL stays the same, so the website needs no change.
