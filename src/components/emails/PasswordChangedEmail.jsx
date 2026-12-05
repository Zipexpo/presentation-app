import * as React from 'react';
import {
    Body,
    Container,
    Head,
    Html,
    Preview,
    Text,
    Hr,
    Section,
} from '@react-email/components';

export const PasswordChangedEmail = ({ name, email }) => (
    <Html lang="vi">
        <Head />
        <Preview>Mật khẩu PresentX của bạn vừa được đổi</Preview>
        <Body style={main}>
            <Container style={container}>
                <Text style={h1}>Đã đổi mật khẩu</Text>
                <Text style={text}>
                    Chào {name || 'bạn'},
                </Text>
                <Text style={text}>
                    Mật khẩu của tài khoản PresentX gắn với email <strong>{email}</strong> vừa được đổi thành công.
                </Text>
                <Section style={box}>
                    <Text style={paragraph}>
                        Nếu bạn không thực hiện thay đổi này, hãy liên hệ quản trị viên ngay.
                    </Text>
                </Section>
                <Hr style={hr} />
                <Text style={footer}>
                    Hệ thống PresentX
                </Text>
            </Container>
        </Body>
    </Html>
);

export default PasswordChangedEmail;

const main = {
    backgroundColor: '#ffffff',
    fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif',
};

const container = {
    margin: '0 auto',
    padding: '20px 0 48px',
};

const h1 = {
    fontSize: '24px',
    lineHeight: '1.3',
    fontWeight: '700',
    color: '#484848',
};

const text = {
    fontSize: '16px',
    lineHeight: '1.4',
    color: '#484848',
    margin: '16px 0',
};

const box = {
    padding: '16px',
    backgroundColor: '#fef2f2',
    borderRadius: '6px',
    margin: '24px 0',
    border: '1px solid #fecaca',
};

const paragraph = {
    fontSize: '15px',
    lineHeight: '1.5',
    margin: '0',
    color: '#b91c1c',
};

const hr = {
    borderColor: '#e6ebf1',
    margin: '20px 0',
};

const footer = {
    fontSize: '13px',
    lineHeight: '1.4',
    color: '#8a8a8a',
    margin: '16px 0',
};
