const sgMail = require('@sendgrid/mail');
require('dotenv').config();

// Initialize SendGrid
sgMail.setApiKey(process.env.SENDGRID_API_KEY);

const RESEND_URL = 'https://api.resend.com/emails';

/**
 * Send one email. Uses Resend when RESEND_API_KEY is set, else SendGrid.
 * @param {{to: string|string[], cc?: string[], from: string, subject: string, text: string}} msg
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function deliver(msg) {
  const resendKey = process.env.RESEND_API_KEY;
  const provider = resendKey ? 'Resend' : 'SendGrid';
  try {
    if (resendKey) {
      const res = await fetch(RESEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: msg.from,
          to: Array.isArray(msg.to) ? msg.to : [msg.to],
          ...(msg.cc && msg.cc.length ? { cc: msg.cc } : {}),
          subject: msg.subject,
          text: msg.text
        })
      });
      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const data = await res.json();
          if (data && data.message) detail = data.message;
        } catch (_) { /* non-JSON error body */ }
        throw new Error(detail);
      }
    } else {
      await sgMail.send(msg);
    }
    return { success: true };
  } catch (error) {
    console.error(`${provider} email error:`, error);
    let errorMessage = 'Email sending failed';
    if (error.response) {
      errorMessage = error.response.body?.errors?.[0]?.message || errorMessage;
    } else if (error.message) {
      errorMessage = error.message;
    }
    return { success: false, error: errorMessage };
  }
}

/**
 * Format email body according to SLA specification
 */
function formatEmailBody(request) {
  const { firstName, lastName, email, phone, message, clinicId, clinicName, selectedProcedures, patientStatus } = request;
  
  let body = 'A new consultation request has been received:\n\n';
  
  body += 'CONTACT INFORMATION:\n';
  body += `- Name: ${firstName} ${lastName}\n`;
  body += `- Email: ${email}\n`;
  body += `- Phone: ${phone || '(not provided)'}\n`;
  body += '\n';
  
  body += 'REQUEST DETAILS:\n';
  body += `- Patient Status: ${patientStatus === 'new' ? 'New patient' : 'Returning patient'}\n`;
  body += '\n';
  
  body += 'CLINIC INFORMATION:\n';
  body += `- Clinic ID: ${clinicId}\n`;
  body += `- Clinic Name: ${clinicName}\n`;
  body += '\n';
  
  if (selectedProcedures && selectedProcedures.length > 0) {
    body += 'SELECTED PROCEDURES:\n';
    let total = 0;
    let unpriced = 0;
    selectedProcedures.forEach((proc, index) => {
      // price can be null (no listed price) or a numeric string from older rows
      const hasPrice = proc.price !== null && proc.price !== undefined && proc.price !== '' && Number.isFinite(Number(proc.price));
      if (hasPrice) {
        const price = Number(proc.price);
        total += price;
        body += `${index + 1}. ${proc.name} - $${price.toFixed(2)}\n`;
      } else {
        unpriced += 1;
        body += `${index + 1}. ${proc.name} - price not listed\n`;
      }
    });
    body += `\nTotal Estimate: $${total.toFixed(2)}`;
    if (unpriced > 0) {
      body += ` (excludes ${unpriced} procedure${unpriced === 1 ? '' : 's'} with no listed price)`;
    }
    body += '\n';
    body += '\n';
  }
  
  if (message) {
    body += 'MESSAGE:\n';
    body += `${message}\n`;
    body += '\n';
  }
  
  body += '---\n';
  body += `Request ID: ${request.requestId}\n`;
  body += `Submitted: ${new Date(request.createdAt).toISOString().replace('T', ' ').substring(0, 19)} UTC\n`;
  
  return body;
}

/**
 * Send consultation request email
 * @param {Object} request - The consultation request object
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function sendConsultationRequestEmail(request) {
  try {
    const emailTo = process.env.CONSULTATION_REQUEST_EMAIL_TO || 'csrequestforwarding@glowra.com';
    const emailFrom = process.env.EMAIL_FROM || 'noreply@glowra.com';
    // CC list: comma-separated; set to an empty string to send no CC.
    const ccRaw = process.env.CONSULTATION_REQUEST_EMAIL_CC ?? 'prathik96@gmail.com';
    const emailCc = ccRaw.split(',').map(s => s.trim()).filter(Boolean);
    const subject = `New Consultation Request - ${request.clinicName} - ${request.requestId}`;
    const body = formatEmailBody(request);
    
    const msg = {
      to: emailTo,
      from: emailFrom,
      subject: subject,
      text: body
    };
    if (emailCc.length) msg.cc = emailCc;

    return await deliver(msg);
  } catch (error) {
    console.error('Consultation email error:', error);
    return { success: false, error: error.message || 'Email sending failed' };
  }
}

/**
 * Format clinic listing email body
 */
function formatClinicListingEmailBody(request) {
  const { clinicName, city, state, address, website, clinicCategory, primaryContactName, email, phone, additionalDetails, message, requestType, requestId, createdAt } = request;
  
  const requestTypeLabel = requestType === 'new' ? 'New Clinic Listing' : 'Clinic Listing Adjustment';
  
  let body = `A new clinic listing request has been received:\n\n`;
  body += `REQUEST TYPE: ${requestTypeLabel}\n\n`;
  
  body += 'CLINIC INFORMATION:\n';
  body += `- Clinic Name: ${clinicName}\n`;
  body += `- Address: ${address}\n`;
  body += `- City: ${city}\n`;
  body += `- State: ${state}\n`;
  if (website) {
    body += `- Website: ${website}\n`;
  }
  if (clinicCategory) {
    body += `- Category: ${clinicCategory}\n`;
  }
  body += '\n';
  
  body += 'CONTACT INFORMATION:\n';
  body += `- Email: ${email}\n`;
  if (primaryContactName) {
    body += `- Primary Contact Name: ${primaryContactName}\n`;
  }
  if (phone) {
    body += `- Phone: ${phone}\n`;
  }
  body += '\n';
  
  if (additionalDetails) {
    body += 'ADDITIONAL DETAILS:\n';
    body += `${additionalDetails}\n`;
    body += '\n';
  }
  
  if (message) {
    body += 'MESSAGE TO GLOWRA:\n';
    body += `${message}\n`;
    body += '\n';
  }
  
  body += '---\n';
  body += `Request ID: ${requestId}\n`;
  body += `Submitted: ${new Date(createdAt).toISOString().replace('T', ' ').substring(0, 19)} UTC\n`;
  
  return body;
}

/**
 * Send clinic listing request email
 * @param {Object} request - The clinic listing request object
 * @returns {Promise<{success: boolean, error?: string}>}
 */
async function sendClinicListingEmail(request) {
  try {
    const emailTo = process.env.CLINIC_LISTING_EMAIL_TO || 'list@glowra.com';
    const emailFrom = process.env.EMAIL_FROM || 'noreply@glowra.com';
    const requestTypeLabel = request.requestType === 'new' ? 'New Listing' : 'Adjustment';
    const subject = `New Clinic Listing Request - ${requestTypeLabel} - ${request.clinicName} - ${request.requestId}`;
    const body = formatClinicListingEmailBody(request);
    
    const msg = {
      to: emailTo,
      from: emailFrom,
      subject: subject,
      text: body
    };

    return await deliver(msg);
  } catch (error) {
    console.error('Clinic listing email error:', error);
    return { success: false, error: error.message || 'Email sending failed' };
  }
}

module.exports = {
  sendConsultationRequestEmail,
  sendClinicListingEmail,
  formatEmailBody,
  formatClinicListingEmailBody
};

