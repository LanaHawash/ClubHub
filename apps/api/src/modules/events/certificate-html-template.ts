import type {
  CertificatePdfData,
} from './certificate-pdf.service';

import {
  normalizeCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

export const CUSTOM_CERTIFICATE_TEMPLATE_VERSION =
  'clubhub-certificate-v2';

export interface CertificateHtmlFonts {
  serif: Buffer;
  italic: Buffer;
  sans: Buffer;
  arabic: Buffer;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return character;
    }
  });
}

function fontData(font: Buffer): string {
  return `data:font/ttf;base64,${font.toString('base64')}`;
}

function localCalendarDate(value: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Hebron',
  }).formatToParts(new Date(value));

  const get = (type: string) =>
    parts.find(part => part.type === type)?.value;

  return `${get('year')}-${get('month')}-${get('day')}`;
}

function formatCalendarDate(value: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00.000Z`));
}

function eventDate(certificate: CertificatePdfData): string {
  const start =
    certificate.event.startDate ??
    localCalendarDate(certificate.event.startsAt);

  const end =
    certificate.event.endDate ??
    (
      certificate.event.endsAt
        ? localCalendarDate(certificate.event.endsAt)
        : null
    );

  const formattedStart = formatCalendarDate(start);

  if (!end || start === end) {
    return formattedStart;
  }

  return (
    formattedStart +
    ' \u2013 ' +
    formatCalendarDate(end)
  );
}

function optionalText(
  className: string,
  value: string | null,
): string {
  if (!value) {
    return '';
  }

  return `
    <p class="${className}" dir="auto">
      ${escapeHtml(value)}
    </p>
  `;
}

function attribution(
  label: string,
  person: {
    name: string;
    professionalTitle: string | null;
    affiliation: string | null;
  } | null,
): string {
  if (!person) {
    return '';
  }

  return `
    <section class="attribution">
      <p class="attribution-label">
        ${escapeHtml(label)}
      </p>

      <p class="attribution-name" dir="auto">
        ${escapeHtml(person.name)}
      </p>

      ${optionalText(
        'attribution-detail',
        person.professionalTitle,
      )}

      ${optionalText(
        'attribution-detail',
        person.affiliation,
      )}
    </section>
  `;
}

export function buildCertificateHtml(
  certificate: CertificatePdfData,
  fonts: CertificateHtmlFonts,
): string {
  if (
    certificate.templateVersion !==
    CUSTOM_CERTIFICATE_TEMPLATE_VERSION
  ) {
    throw new Error(
      'Unsupported customizable certificate template.',
    );
  }

  const configuration =
    normalizeCertificateConfiguration(
      certificate.certificateConfiguration,
    );

  const appearance = configuration.appearance;
  const layout = configuration.layout;
  const trimColor = appearance.trimColor ?? appearance.accentColor;

  const recognition =
    certificate.participationType === 'ORGANIZER'
      ? 'In recognition of your contribution as an organizer of'
      : 'In recognition of your participation in';

  const clubs = [
    certificate.primaryClub.name,

    ...certificate.collaboratingClubs.map(
      club => club.name,
    ),
  ];

  const clubNames = clubs
    .map(name => `
      <bdi dir="auto">${escapeHtml(name)}</bdi>
    `)
    .join('<span class="club-separator"> &middot; </span>');

  return `
<!DOCTYPE html>

<html lang="en">

<head>
  <meta charset="UTF-8">

  <meta
    http-equiv="Content-Security-Policy"
    content="
      default-src 'none';
      style-src 'unsafe-inline';
      font-src data:;
      img-src data:;
      script-src 'none';
      connect-src 'none';
      base-uri 'none';
      form-action 'none';
    "
  >

  <title>${escapeHtml(configuration.title)}</title>

  <style>

    @font-face {
      font-family: CertificateSerif;
      src: url('${fontData(fonts.serif)}')
        format('truetype');
      font-weight: 400;
      font-style: normal;
    }

    @font-face {
      font-family: CertificateItalic;
      src: url('${fontData(fonts.italic)}')
        format('truetype');
      font-weight: 400;
      font-style: italic;
    }

    @font-face {
      font-family: CertificateSans;
      src: url('${fontData(fonts.sans)}')
        format('truetype');
      font-weight: 100 900;
    }

   

    :root {
      --paper: ${appearance.backgroundColor};
      --ink: ${appearance.textColor};
      --accent: ${appearance.accentColor};
      --trim: ${trimColor};
    }

    * {
      box-sizing: border-box;
    }

    html,
    body {
      margin: 0;
      padding: 0;
    }

    body {
      color: var(--ink);
      background: var(--paper);

     font-family:
  CertificateArabicScript,
  CertificateSans,
  sans-serif;
font-synthesis: none;

      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .certificate {
      width: 1120px;
      min-height: 720px;

      padding: 24px;

      background: var(--paper);

      text-align: center;
    }

    .frame {
      min-height: 672px;

      padding: 42px 64px;

      border: 6px double var(--trim);
    }

    .certificate-midnight .frame {
      border-radius: 28px;
      outline: 1px solid var(--accent);
      outline-offset: 7px;
      box-shadow: inset 0 0 0 8px var(--paper),
                  inset 0 0 0 10px var(--trim);
    }

    .certificate-midnight .emblem {
      background: var(--accent);
      color: var(--paper);
      outline: 3px double var(--trim);
      outline-offset: 5px;
    }

    .certificate-midnight .divider {
      width: 160px;
      background: linear-gradient(90deg, var(--trim), var(--accent), var(--trim));
    }

    .certificate-ribbon .frame {
      position: relative;
      border-inline-width: 12px;
      padding-inline: 58px;
    }

    /* Keep the pennants within the reserved horizontal frame padding. */
    .certificate-ribbon .frame::before,
    .certificate-ribbon .frame::after {
      content: "";
      position: absolute;
      top: 0;
      width: 32px;
      height: 116px;
      background: var(--accent);
      border-inline: 5px solid var(--trim);
      clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 82%, 0 100%);
    }

    .certificate-ribbon .frame::before {
      left: 8px;
    }

    .certificate-ribbon .frame::after {
      right: 8px;
    }

    p {
  margin: 0;

  overflow-wrap: anywhere;
  white-space: normal;
}

   .brand {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: normal;
}

    .emblem {
      display: flex;
      align-items: center;
      justify-content: center;

      width: 72px;
      height: 72px;

      margin: 18px auto;

      border: 2px solid var(--accent);
      border-radius: 50%;

      color: var(--accent);

      font-size: 34px;
    }

    .institution {
      font-size: 20px;
      margin-bottom: 10px;
    }

    .clubs {
      font-size: 20px;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }

    .club-separator {
      color: var(--accent);
    }

    .title {
      margin: 24px 0;

      font-family:
  CertificateArabicScript,
  CertificateSerif,
  serif;

font-synthesis: none;

      font-size: 60px;
      font-weight: 400;
      line-height: 1.25;

      overflow-wrap: anywhere;
    }

    @font-face {
  font-family: CertificateArabicScript;

  src: url('${fontData(fonts.arabic)}')
    format('truetype');

  font-weight: 400 700;
  font-style: normal;

  unicode-range:
    U+0600-06FF,
    U+0750-077F,
    U+0870-089F,
    U+08A0-08FF,
    U+FB50-FDFF,
    U+FE70-FEFF;
}

    .presented-to {
      font-size: 22px;
    }

    .recipient {
      margin: 12px 0 24px;

     font-family:
  CertificateArabicScript,
  CertificateItalic,
  serif;

font-synthesis: none;

      font-style: italic;
      font-size: 50px;
      line-height: 1.4;
    }

    .recognition {
      font-size: 21px;
      line-height: 1.5;
    }

    .event-title {
      margin-top: 8px;
      font-size: 28px;
      font-weight: 600;
      line-height: 1.5;
    }

    .description {
      margin: 18px auto 0;
      max-width: 850px;

      font-size: 20px;
      line-height: 1.6;
      white-space: pre-line;
    }

    .divider {
      width: 80px;
      height: 2px;

      margin: 24px auto;

      background: var(--accent);
    }

    .event-date {
      font-size: 20px;
    }

    .attributions {
      display: flex;
      justify-content: center;
      align-items: flex-start;

      flex-wrap: wrap;

      gap: 30px;

      margin-top: 30px;
    }

    .attribution {
      flex: 1 1 280px;

      max-width: 420px;
      min-width: 0;
    }

    .attribution-label {
      margin-bottom: 8px;

      font-size: 14px;
      letter-spacing: 1px;
      text-transform: uppercase;
    }

    .attribution-name {
     font-family:
  CertificateArabicScript,
  CertificateSerif,
  serif;

font-synthesis: none;

      font-size: 25px;
      line-height: 1.4;
    }

    .attribution-detail {
      margin-top: 4px;

      font-size: 16px;
      line-height: 1.5;
    }

    .prepared-by {
      margin-top: 24px;

      font-size: 16px;
      line-height: 1.5;
    }

    .footer {
      margin-top: 24px;

      font-size: 13px;
    }

  </style>
</head>

<body>

  <main class="certificate certificate-${layout}">

    <div class="frame">

      <p class="brand">ClubHub</p>

     <div class="emblem" aria-hidden="true">
  <svg
    width="34"
    height="34"
    viewBox="0 0 24 24"
    fill="currentColor"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M12 2.5L14.9 8.4L21.4 9.3L16.7 13.9L17.8 20.4L12 17.3L6.2 20.4L7.3 13.9L2.6 9.3L9.1 8.4Z"
    />
  </svg>
</div>

      ${optionalText(
        'institution',
        configuration.hostingInstitution,
      )}

      <div class="clubs">
        ${clubNames}
      </div>

      <h1 class="title" dir="auto">
        ${escapeHtml(configuration.title)}
      </h1>

      <p class="presented-to" dir="auto">
        ${escapeHtml(configuration.presentedToLabel)}
      </p>

      <p class="recipient" dir="auto">
        ${escapeHtml(certificate.recipientName)}
      </p>

      <p class="recognition">
        ${escapeHtml(recognition)}
      </p>

      <p class="event-title" dir="auto">
        ${escapeHtml(certificate.event.title)}
      </p>

      ${optionalText(
        'description',
        configuration.description,
      )}

      <div class="divider"></div>

      ${
        configuration.showEventDate
          ? optionalText(
              'event-date',
              eventDate(certificate),
            )
          : ''
      }

      ${
        configuration.presenter ||
        configuration.signOff
          ? `
            <div class="attributions">

              ${attribution(
                'Presented by',
                configuration.presenter,
              )}

              ${attribution(
                'Authorized sign-off',
                configuration.signOff,
              )}

            </div>
          `
          : ''
      }

      ${
        configuration.preparedBy
          ? optionalText(
              'prepared-by',
              'Prepared by: ' +
                configuration.preparedBy,
            )
          : ''
      }

      <p class="footer">
        Certificate No.
        <bdi dir="ltr">
          ${escapeHtml(certificate.certificateNumber)}
        </bdi>
      </p>

    </div>

  </main>

</body>

</html>
  `;
}