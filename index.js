const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  downloadMediaMessage
} = require("@whiskeysockets/baileys");

const qrcode = require("qrcode-terminal");

const APPS_SCRIPT_URL =
"https://script.google.com/macros/s/AKfycbwREHaPN-tZvdHulM2nFQfFj7VItdjmSLH3ROLHtaU0Z1CM5KIkZM3Tsy139PWUyAwk/exec";


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}


async function downloadPhotoWithRetry(sock, msg, maxAttempts = 4) {

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {

    try {

      console.log(
        "Mengambil foto... Percobaan " +
        attempt +
        "/" +
        maxAttempts
      );

      const buffer =
        await downloadMediaMessage(
          msg,
          "buffer",
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage
          }
        );

      if (!buffer || buffer.length === 0) {
        throw new Error("Foto kosong.");
      }

      console.log(
        "Foto berhasil dibaca. Ukuran: " +
        buffer.length +
        " bytes"
      );

      return buffer;

    } catch (error) {

      console.log(
        "Gagal mengambil foto pada percobaan " +
        attempt +
        ":"
      );

      console.log(error.message || error);

      if (attempt < maxAttempts) {

        console.log(
          "Menunggu 5 detik lalu mencoba lagi..."
        );

        await sleep(5000);

      } else {

        throw new Error(
          "Foto gagal diambil setelah " +
          maxAttempts +
          " percobaan."
        );
      }
    }
  }
}


async function sendToAppsScriptWithRetry(
  payload,
  maxAttempts = 4
) {

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {

    try {

      console.log(
        "Mengirim data ke Google Sheet... Percobaan " +
        attempt +
        "/" +
        maxAttempts
      );


      const response =
        await fetch(
          APPS_SCRIPT_URL,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json"
            },

            body:
              JSON.stringify(payload),

            signal:
              AbortSignal.timeout(30000)
          }
        );


      const result =
        await response.text();


      if (!response.ok) {

        throw new Error(
          "HTTP " +
          response.status +
          ": " +
          result
        );
      }


      console.log("");
      console.log(
        "RESPON GOOGLE APPS SCRIPT:"
      );
      console.log(result);


      return result;


    } catch (error) {

      console.log("");
      console.log(
        "Gagal mengirim ke Google Apps Script pada percobaan " +
        attempt +
        ":"
      );

      console.log(
        error.message || error
      );


      if (attempt < maxAttempts) {

        console.log(
          "Menunggu 5 detik lalu mencoba lagi..."
        );

        await sleep(5000);

      } else {

        throw new Error(
          "Pengiriman ke Google Apps Script gagal setelah " +
          maxAttempts +
          " percobaan."
        );
      }
    }
  }
}


async function startBot() {

  const {
    state,
    saveCreds
  } =
    await useMultiFileAuthState(
      "auth_info_baileys"
    );


  const sock =
    makeWASocket({
      auth: state,
      printQRInTerminal: false
    });


  sock.ev.on(
    "creds.update",
    saveCreds
  );


  sock.ev.on(
    "connection.update",
    ({
      connection,
      lastDisconnect,
      qr
    }) => {

      if (qr) {

        console.log("");
        console.log(
          "=========================================="
        );
        console.log(
          "       SCAN QR CODE WHATSAPP"
        );
        console.log(
          "=========================================="
        );

        qrcode.generate(
          qr,
          {
            small: false
          }
        );
      }


      if (connection === "connecting") {

        console.log(
          "Menghubungkan ke WhatsApp..."
        );
      }


      if (connection === "open") {

        console.log("");
        console.log(
          "=========================================="
        );
        console.log(
          "       REBOX WA BOT TERHUBUNG!"
        );
        console.log(
          "=========================================="
        );
        console.log("");
      }


      if (connection === "close") {

        const shouldReconnect =
          lastDisconnect?.error?.output?.statusCode !==
          DisconnectReason.loggedOut;


        console.log(
          "Koneksi WhatsApp terputus."
        );


        if (shouldReconnect) {

          console.log(
            "Mencoba menghubungkan kembali..."
          );


          setTimeout(() => {

            startBot();

          }, 5000);


        } else {

          console.log(
            "WhatsApp logout. Silakan scan QR kembali."
          );
        }
      }
    }
  );


  sock.ev.on(
    "messages.upsert",
    async ({
      messages
    }) => {

      try {

        const msg =
          messages[0];


        if (!msg || !msg.message) {
          return;
        }


        const remoteJid =
          msg.key.remoteJid || "";


        if (
          remoteJid ===
          "status@broadcast"
        ) {
          return;
        }


        const message =
          msg.message;


        let text = "";


        if (
          message.conversation
        ) {

          text =
            message.conversation;

        } else if (
          message
            .extendedTextMessage
            ?.text
        ) {

          text =
            message
              .extendedTextMessage
              .text;

        } else if (
          message
            .imageMessage
            ?.caption
        ) {

          text =
            message
              .imageMessage
              .caption;
        }


        console.log("");
        console.log(
          "=========================================="
        );
        console.log(
          "          PESAN WHATSAPP MASUK"
        );
        console.log(
          "=========================================="
        );
        console.log(
          "Pesan:",
          text
        );


        if (
          !text ||
          !text
            .trim()
            .toUpperCase()
            .startsWith("REBOX")
        ) {

          console.log(
            "Bukan laporan REBOX."
          );

          console.log(
            "=========================================="
          );

          return;
        }


        const data =
          parseReboxMessage(text);


        if (!data) {

          console.log(
            "Format laporan REBOX tidak terbaca."
          );

          console.log(
            "=========================================="
          );

          return;
        }


        console.log("");
        console.log(
          "DATA REBOX TERBACA"
        );
        console.log(
          "------------------------------------------"
        );

        console.log(
          "Tanggal:",
          data.tanggal
        );

        console.log(
          "Operator:",
          data.operator
        );

        console.log(
          "Serial Number:",
          data.serial_number
        );

        console.log(
          "Room:",
          data.room
        );

        console.log(
          "Lokasi:",
          data.lokasi
        );

        console.log(
          "Qty:",
          data.qty
        );

        console.log(
          "Kondisi:",
          data.kondisi
        );

        console.log(
          "Plan Rebox:",
          data.plan_rebox
        );

        console.log(
          "Status:",
          data.status
        );

        console.log(
          "Persentase:",
          data.persentasi
        );


        let imageBase64 = "";
        let imageMimeType = "";


        if (
          message.imageMessage
        ) {

          console.log("");
          console.log(
            "Foto REBOX terdeteksi."
          );


          const buffer =
            await downloadPhotoWithRetry(
              sock,
              msg,
              4
            );


          /*
           * FOTO TIDAK DIKOMPRES.
           * BUFFER DIUBAH LANGSUNG KE BASE64.
           */

          imageBase64 =
            Buffer
              .from(buffer)
              .toString(
                "base64"
              );


          imageMimeType =
            message
              .imageMessage
              .mimetype ||
            "image/jpeg";


          console.log(
            "Foto siap dikirim."
          );

        } else {

          console.log("");
          console.log(
            "Tidak ada foto pada pesan ini."
          );
        }


        const payload = {

          tanggal:
            data.tanggal,

          operator:
            data.operator,

          serial_number:
            data.serial_number,

          room:
            data.room,

          lokasi:
            data.lokasi,

          qty:
            data.qty,

          kondisi:
            data.kondisi,

          plan_rebox:
            data.plan_rebox,

          status:
            data.status,

          persentasi:
            data.persentasi,

          foto_base64:
            imageBase64,

          foto_mimeType:
            imageMimeType
        };


        const result =
          await sendToAppsScriptWithRetry(
            payload,
            4
          );


        console.log("");
        console.log(
          "=========================================="
        );
        console.log(
          "       REBOX BERHASIL DIPROSES"
        );
        console.log(
          "=========================================="
        );


      } catch (error) {

        console.log("");
        console.log(
          "ERROR:"
        );

        console.log(
          error
        );

        console.log("");
        console.log(
          "=========================================="
        );
      }

    }
  );
}


function parseReboxMessage(text) {

  const lines =
    text
      .split(/\r?\n/)
      .map(
        line =>
          line.trim()
      )
      .filter(
        line =>
          line !== ""
      );


  const data = {

    tanggal:
      getValue(
        lines,
        "Tanggal"
      ),

    operator:
      getValue(
        lines,
        "Operator"
      ),

    serial_number:
      getValue(
        lines,
        "Serial Number"
      ),

    room:
      getValue(
        lines,
        "Room"
      ),

    lokasi:
      getValue(
        lines,
        "Lokasi"
      ),

    qty:
      getValue(
        lines,
        "Qty"
      ),

    kondisi:
      getValue(
        lines,
        "Kondisi"
      ),

    plan_rebox:
      getValue(
        lines,
        "Plan Rebox"
      ),

    status:
      getValue(
        lines,
        "Status"
      ),

    persentasi:
      getValue(
        lines,
        "Persentase"
      ) || "0%"
  };


  if (!data.tanggal) {
    return null;
  }


  if (!data.operator) {
    return null;
  }


  if (!data.serial_number) {
    return null;
  }


  return data;
}


function getValue(
  lines,
  label
) {

  const line =
    lines.find(
      item =>
        item
          .toLowerCase()
          .startsWith(
            label
              .toLowerCase() +
            ":"
          )
    );


  if (!line) {
    return "";
  }


  return line
    .substring(
      label.length + 1
    )
    .trim();
}


startBot();