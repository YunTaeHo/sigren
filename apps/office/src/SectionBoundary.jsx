import {Component} from 'react';

export const errorText='이 부분 오류';
export const retryText='다시 불러오는 중';
export const RETRY_DELAYS=[5e3,15e3,30e3,60e3];

export default class SectionBoundary extends Component {
  state={failed:false,retrying:false};
  retries=0;
  timer=null;

  static getDerivedStateFromError(){
    return {failed:true,retrying:false};
  }

  componentDidCatch(error){
    if(!this.props.canRetry?.(error)||this.retries>=RETRY_DELAYS.length)return;
    clearTimeout(this.timer);
    this.timer=setTimeout(this.retry,RETRY_DELAYS[this.retries]);
    this.retries+=1;
    this.setState({retrying:true});
  }

  retry=()=>{
    this.props.beforeRetry?.();
    this.setState({failed:false,retrying:false});
  };

  componentWillUnmount(){
    clearTimeout(this.timer);
  }

  render(){
    if(!this.state.failed)return this.props.children;
    const {fallback}=this.props;
    if(typeof fallback==='function')return fallback(this.state.retrying?retryText:errorText);
    return fallback??<span role="alert" className="section-error">{errorText}</span>;
  }
}
